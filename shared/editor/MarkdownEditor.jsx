import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import {
  HighlightStyle, bracketMatching, foldGutter, indentOnInput, syntaxHighlighting,
} from "@codemirror/language";
import { tags } from "@lezer/highlight";
import { highlightSelectionMatches, search, searchKeymap } from "@codemirror/search";
import { Compartment, EditorState } from "@codemirror/state";
import {
  EditorView, drawSelection, dropCursor, highlightActiveLine, highlightActiveLineGutter,
  keymap, lineNumbers, rectangularSelection,
} from "@codemirror/view";
import { theme as antdTheme } from "antd";
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";

/**
 * 正文编辑器（Plan 09 · D1 / ZP-FE-02）：**CodeMirror 6 源码增强模式，不做 WYSIWYG。**
 *
 * 为什么不选富文本：落盘的 md 文件是 8 件套的真源，编辑器必须无损。0820 反馈里渲染
 * 失败的那几种语法（`:::color4`、`<details>/<summary>`、无前导竖线表格、`------`）
 * 恰恰是富文本双向转换最先丢掉的东西——用 WYSIWYG 等于把「渲染不出来」换成
 * 「保存一次就没了」，更糟。工具条 + 快捷键 + 拖拽插图代替手打标记，无损。
 *
 * 换掉 `Input.TextArea` 的另一个理由是性能：技术追踪那类含数百行表格的长文档，
 * textarea 每次按键都要重排整个文本节点，实测有可感延迟；CM6 只渲染视口内的行。
 *
 * 对外契约（`ref`）：
 *   focus()                              取回焦点
 *   getCursor()                          当前光标偏移（null = 编辑器没被聚焦过）
 *   insertAtCursor(text, {at})           在光标 / 指定偏移处插入，自动补空行
 *   insertBlock(text, {cursorLine})      整块插入（表格、容器、代码块）
 *   wrapSelection(before, after, ph)     包住选区；无选区则插模板并选中占位符
 *   prefixLines(mark)                    给选中的每一行加前缀（标题 / 列表 / 引用）
 *   posAtCoords(x, y)                    屏幕坐标 → 文档偏移（拖拽落点用）
 *   replaceRange(from, to, text)         替换一段（上传占位符转正式引用用）
 */

const DROP_LINE_CLASS = "cm-drop-cursor-line";

const MarkdownEditor = forwardRef(function MarkdownEditor(
  {
    value,
    onChange,
    format = "markdown",
    readOnly = false,
    placeholder = "",
    onSave,
    onDropFiles,
    onDropAsset,
    onPasteFiles,
  },
  ref
) {
  const host = useRef(null);
  const view = useRef(null);
  const onChangeRef = useRef(onChange);
  const handlers = useRef({});
  const [dropPos, setDropPos] = useState(null);
  const { token } = antdTheme.useToken();

  onChangeRef.current = onChange;
  handlers.current = { onSave, onDropFiles, onDropAsset, onPasteFiles, readOnly };

  const editable = useMemo(() => new Compartment(), []);
  const themeComp = useMemo(() => new Compartment(), []);

  // 语法高亮同样吃 antd token：标题 / 强调 / 链接 / 代码四类足够了，
  // 再多的色彩只会让长文档更难扫读
  const highlight = useMemo(
    () =>
      syntaxHighlighting(
        HighlightStyle.define([
          { tag: tags.heading, color: token.colorPrimaryText, fontWeight: "700" },
          { tag: tags.strong, fontWeight: "700" },
          { tag: tags.emphasis, fontStyle: "italic" },
          { tag: [tags.link, tags.url], color: token.colorLink },
          { tag: [tags.monospace, tags.meta], color: token.colorTextTertiary },
          { tag: tags.quote, color: token.colorTextSecondary },
        ])
      ),
    [token]
  );

  // 主题由 antd design token 生成，跟随亮/暗色 —— 编辑器不该是页面里唯一不跟主题的块
  const cmTheme = useMemo(
    () =>
      EditorView.theme(
        {
          "&": {
            height: "100%",
            fontSize: "13.5px",
            backgroundColor: token.colorFillQuaternary,
            color: token.colorText,
            border: `1px solid ${token.colorBorderSecondary}`,
            borderRadius: `${token.borderRadius}px`,
          },
          "&.cm-focused": { outline: `2px solid ${token.colorPrimaryBorderHover}` },
          ".cm-scroller": {
            fontFamily: '"JetBrains Mono", Consolas, monospace',
            lineHeight: "1.85",
          },
          ".cm-content": { padding: "12px 0" },
          ".cm-gutters": {
            backgroundColor: "transparent",
            color: token.colorTextQuaternary,
            border: "none",
          },
          ".cm-activeLine": { backgroundColor: token.colorFillTertiary },
          ".cm-activeLineGutter": { backgroundColor: "transparent", color: token.colorTextTertiary },
          ".cm-selectionBackground, ::selection": { backgroundColor: token.colorPrimaryBg },
          ".cm-panels": { backgroundColor: token.colorBgElevated, color: token.colorText },
          [`.${DROP_LINE_CLASS}`]: {
            borderTop: `2px solid ${token.colorPrimary}`,
          },
        },
        { dark: token.colorBgBase !== "#fff" && token.colorBgBase !== "#ffffff" }
      ),
    [token]
  );

  // ---- 建 view（只建一次；value 的后续变化走 dispatch，不重建，否则光标每次都跳回开头）
  useEffect(() => {
    if (!host.current) return undefined;

    const saveKey = {
      key: "Mod-s",
      preventDefault: true,
      run: () => {
        handlers.current.onSave?.();
        return true;
      },
    };
    const boldKey = {
      key: "Mod-b",
      preventDefault: true,
      run: () => {
        api.wrapSelection("**", "**", "文字");
        return true;
      },
    };
    const italicKey = {
      key: "Mod-i",
      preventDefault: true,
      run: () => {
        api.wrapSelection("*", "*", "文字");
        return true;
      },
    };

    const state = EditorState.create({
      doc: value || "",
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        foldGutter(),
        drawSelection(),
        dropCursor(),
        rectangularSelection(),
        indentOnInput(),
        bracketMatching(),
        search({ top: true }),
        highlightSelectionMatches(),
        EditorView.lineWrapping, // 软换行：长表格行不横向滚动
        format === "markdown" ? markdown() : [],
        keymap.of([saveKey, boldKey, italicKey, ...searchKeymap, ...historyKeymap,
          ...defaultKeymap, indentWithTab]),
        editable.of([EditorView.editable.of(!readOnly), EditorState.readOnly.of(readOnly)]),
        themeComp.of([cmTheme, highlight]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) onChangeRef.current?.(update.state.doc.toString());
        }),
        EditorView.domEventHandlers({
          dragover(event, v) {
            if (!hasDropPayload(event)) return false;
            event.preventDefault();
            setDropPos(v.posAtCoords({ x: event.clientX, y: event.clientY }));
            return false;
          },
          dragleave() {
            setDropPos(null);
            return false;
          },
          drop(event, v) {
            if (handlers.current.readOnly) return false;
            if (!hasDropPayload(event)) return false;
            event.preventDefault();
            setDropPos(null);
            // 精确插到松手位置：坐标 → 文档偏移（§6.2 的第二条插入路径）
            const at = v.posAtCoords({ x: event.clientX, y: event.clientY });
            const assetJson = event.dataTransfer.getData("application/x-nes-asset");
            if (assetJson) {
              try {
                handlers.current.onDropAsset?.(JSON.parse(assetJson), at);
              } catch {
                /* 拖进来的不是资产载荷，忽略 */
              }
              return true;
            }
            const files = imageFilesOf(event.dataTransfer.files);
            if (files.length) handlers.current.onDropFiles?.(files, at);
            return true;
          },
          paste(event, v) {
            if (handlers.current.readOnly) return false;
            const files = imageFilesOf(event.clipboardData?.files);
            if (!files.length) return false;
            event.preventDefault();
            handlers.current.onPasteFiles?.(files, v.state.selection.main.head);
            return true;
          },
        }),
      ],
    });

    const instance = new EditorView({ state, parent: host.current });
    view.current = instance;
    return () => {
      instance.destroy();
      view.current = null;
    };
    // 只在挂载时建一次：format 决定语法高亮扩展，切产物时组件会因 key 变化整体重建
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- 外部 value 变化（切产物 / 导入文件 / 保存后回填）→ 整篇替换
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    const current = v.state.doc.toString();
    if (current === (value || "")) return;
    v.dispatch({ changes: { from: 0, to: current.length, insert: value || "" } });
  }, [value]);

  useEffect(() => {
    view.current?.dispatch({ effects: editable.reconfigure([EditorView.editable.of(!readOnly), EditorState.readOnly.of(readOnly)]) });
  }, [readOnly, editable]);

  useEffect(() => {
    view.current?.dispatch({ effects: themeComp.reconfigure([cmTheme, highlight]) });
  }, [cmTheme, highlight, themeComp]);

  // ---- 对外原语
  const api = useMemo(() => {
    const clampedHead = () => {
      const v = view.current;
      return v ? v.state.selection.main.head : 0;
    };

    /** 插入前后补空行：块级元素紧贴上一段会被 Markdown 当成同一段 */
    const padded = (v, at, text) => {
      const doc = v.state.doc;
      const before = at > 0 ? doc.sliceString(Math.max(0, at - 2), at) : "\n\n";
      const after = at < doc.length ? doc.sliceString(at, Math.min(doc.length, at + 2)) : "\n\n";
      const lead = before.endsWith("\n\n") || at === 0 ? "" : before.endsWith("\n") ? "\n" : "\n\n";
      const tail = after.startsWith("\n\n") || at === doc.length ? "" : after.startsWith("\n") ? "\n" : "\n\n";
      return `${lead}${text}${tail}`;
    };

    const insertAtCursor = (text, { at } = {}) => {
      if (handlers.current.readOnly) return null;
      const v = view.current;
      if (!v) return null;
      const pos = Math.max(0, Math.min(at ?? clampedHead(), v.state.doc.length));
      const insert = padded(v, pos, text);
      v.dispatch({
        changes: { from: pos, insert },
        selection: { anchor: pos + insert.length },
        scrollIntoView: true,
      });
      v.focus();
      return { from: pos, to: pos + insert.length };
    };

    return {
      focus: () => view.current?.focus(),
      getCursor: () => (view.current ? view.current.state.selection.main.head : null),
      posAtCoords: (x, y) => view.current?.posAtCoords({ x, y }) ?? null,
      docLength: () => view.current?.state.doc.length ?? 0,

      insertAtCursor,

      insertBlock(text, { cursorLine } = {}) {
        const v = view.current;
        if (!v) return null;
        const range = insertAtCursor(text);
        if (range && cursorLine != null) {
          const line = v.state.doc.lineAt(range.from);
          const target = v.state.doc.line(Math.min(line.number + cursorLine, v.state.doc.lines));
          v.dispatch({ selection: { anchor: target.from } });
        }
        return range;
      },

      wrapSelection(before, after = before, placeholder = "文字") {
        if (handlers.current.readOnly) return;
        const v = view.current;
        if (!v) return;
        const { from, to } = v.state.selection.main;
        const selected = v.state.doc.sliceString(from, to);
        const body = selected || placeholder;
        const insert = `${before}${body}${after}`;
        v.dispatch({
          changes: { from, to, insert },
          // 无选区时把占位符选中，直接打字即可覆盖
          selection: selected
            ? { anchor: from + insert.length }
            : { anchor: from + before.length, head: from + before.length + body.length },
        });
        v.focus();
      },

      prefixLines(mark) {
        if (handlers.current.readOnly) return;
        const v = view.current;
        if (!v) return;
        const { from, to } = v.state.selection.main;
        const first = v.state.doc.lineAt(from);
        const last = v.state.doc.lineAt(to);
        const changes = [];
        for (let n = first.number; n <= last.number; n += 1) {
          const line = v.state.doc.line(n);
          // 已有同类前缀就换掉，避免点两次变成 "## ## 标题"
          const existing = /^(#{1,6}\s|>\s?|[-*+]\s|\d+[.)]\s)/.exec(line.text);
          changes.push({
            from: line.from,
            to: line.from + (existing ? existing[0].length : 0),
            insert: mark,
          });
        }
        v.dispatch({ changes });
        v.focus();
      },

      replaceRange(from, to, text) {
        const v = view.current;
        if (!v) return;
        v.dispatch({ changes: { from, to, insert: text } });
      },

      /** 找到第一处占位符并替换（图片上传完成后原地转正式引用） */
      replaceFirst(needle, text) {
        const v = view.current;
        if (!v) return false;
        const at = v.state.doc.toString().indexOf(needle);
        if (at < 0) return false;
        v.dispatch({ changes: { from: at, to: at + needle.length, insert: text } });
        return true;
      },
    };
  }, []);

  useImperativeHandle(ref, () => api, [api]);

  // 拖拽落点指示线：CM6 自带的 dropCursor 只在原生拖文本时出现，
  // 从右侧资产列表拖过来的自定义载荷要自己画一条 —— 用户得看得见图会落在哪
  const dropTop = useDropIndicator(view, host, dropPos);

  return (
    <div className="md-editor-host" ref={host}>
      {dropTop != null && (
        <div
          className={DROP_LINE_CLASS}
          style={{ top: dropTop, borderTop: `2px solid ${token.colorPrimary}` }}
        />
      )}
      {!value && placeholder && (
        <div className="md-editor-placeholder" style={{ color: token.colorTextQuaternary }}>
          {placeholder}
        </div>
      )}
    </div>
  );
});

function useDropIndicator(view, host, dropPos) {
  return useMemo(() => {
    const v = view.current;
    if (v == null || dropPos == null) return null;
    const coords = v.coordsAtPos(dropPos);
    const box = host.current?.getBoundingClientRect();
    if (!coords || !box) return null;
    return coords.top - box.top;
  }, [view, host, dropPos]);
}

function hasDropPayload(event) {
  const dt = event.dataTransfer;
  if (!dt) return false;
  return (
    Array.from(dt.types || []).includes("application/x-nes-asset") ||
    Array.from(dt.types || []).includes("Files")
  );
}

function imageFilesOf(fileList) {
  return Array.from(fileList || []).filter((f) => f.type.startsWith("image/"));
}

export default MarkdownEditor;
