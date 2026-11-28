import {

  ArrowLeftOutlined,

} from "@ant-design/icons";

import { Alert, Button, Progress, Space, Tag, Typography } from "antd";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {

  getContent, getPaperCitations, listAssets, saveContent, uploadAssets, uploadContent,

} from "../../api/papers.js";

import AssetRail from "../editor/AssetRail.jsx";

import MarkdownWorkspace from "../../../shared/editor/MarkdownWorkspace.jsx";

import ErrorRetry from "../state/ErrorRetry.jsx";

import Loading from "../state/Loading.jsx";

import { useToast } from "../Toast.jsx";

import { render } from "../../../shared/markdown/index.js";

import CitationReport from "../../../shared/research/CitationReport.jsx";



/**

 * 单件正文编辑（Plan 12 F7）—— 从 `PaperEditor` 平移出来的产物校对能力，内容未改：

 * CodeMirror 6 源码编辑 + 与前台同一个渲染器的分栏预览 + 可折叠的图片资产栏。

 *

 * 变的是**进入方式**：过去是六个平铺的产物页签，现在从「文档与文件」清单点某一行的

 * 「编辑」进来，左上角「← 返回文件清单」回去。未保存时两处都拦（返回清单、切顶层页签）——

 * 长文校对的成果不能因为点错一下就没了。

 *

 * 保存语义与原来一致：版本 +1、旧红线结论作废重校、已发布内容下架回草稿。

 */



/**

 * 插图片段（§6.2）。**统一用 `images/xxx` 相对路径** —— 与落盘归一化、assets 路由、

 * 前台 imageBase 三方一致；写成别的形式就是又一次破图。

 */

function snippetOf(asset, mode) {

  const alt = asset.altText || asset.label || asset.name;

  if (mode === "figure") {

    return (

      `<figure>\n  <img src="${asset.path}" alt="${alt}">\n` +

      `  <figcaption>${asset.caption || alt}</figcaption>\n</figure>`

    );

  }

  return `![${alt}](${asset.path})`;

}



/** 上传中的占位符：上传完成后原地替换成正式引用，用户不用等着才能继续写 */

const uploadingMark = (name) => `![上传中… ${name}]()`;



export default function DocumentEditor({

  paperId,

  fileType,

  writable,

  assetsKey,

  onBack,

  onDirtyChange,

  onSaved,

  onAssetsChanged,

}) {

  const toast = useToast();

  const [doc, setDoc] = useState({ loading: true, error: null, data: null });

  const [draft, setDraft] = useState("");

  const [citationReference, setCitationReference] = useState("");

  const [saving, setSaving] = useState(false);

  const [uploadPercent, setUploadPercent] = useState(null);

  const [mode, setMode] = useState("split"); // edit | split | preview

  const [railOpen, setRailOpen] = useState(false);

  const [insertMode, setInsertMode] = useState("markdown"); // markdown | figure

  const editorRef = useRef(null);



  const dirty = Boolean(doc.data) && draft !== doc.data.content;



  const loadDoc = useCallback(() => {

    setDoc({ loading: true, error: null, data: null });

    getContent(paperId, fileType)

      .then((data) => {

        setDoc({ loading: false, error: null, data });

        setDraft(data.content);

      })

      .catch((error) => setDoc({ loading: false, error, data: null }));

  }, [paperId, fileType]);



  useEffect(loadDoc, [loadDoc]);

  useEffect(() => {

    if (fileType !== "citation_md") return;

    let active = true;

    getPaperCitations(paperId)

      .then((data) => { if (active) setCitationReference(data?.gb || ""); })

      .catch(() => { if (active) setCitationReference(""); });

    return () => { active = false; };

  }, [paperId, fileType]);



  // 把脏状态提上去：父组件据此拦「返回清单」与「切顶层页签」

  useEffect(() => {

    onDirtyChange?.(dirty);

    return () => onDirtyChange?.(false);

  }, [dirty, onDirtyChange]);



  const applyResult = useCallback(

    (result, content) => {

      toast.success(result.message);

      setDoc((s) => ({

        ...s,

        data: { ...s.data, content, version: result.version, exists: true },

      }));

      setDraft(content);

      onSaved?.();

    },

    [toast, onSaved]

  );



  const save = useCallback(async () => {

    if (!dirty || saving) return;

    setSaving(true);

    try {

      const result = await saveContent(paperId, fileType, draft);

      applyResult(result, draft);

    } catch (e) {

      toast.error(e.message);

    } finally {

      setSaving(false);

    }

  }, [paperId, fileType, draft, dirty, saving, toast, applyResult]);



  // Ctrl/Cmd + S 保存（长文校对时最顺手的动作）

  useEffect(() => {

    const onKey = (e) => {

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {

        e.preventDefault();

        save();

      }

    };

    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);

  }, [save]);



  async function importFile(file) {

    setSaving(true);

    setUploadPercent(0);

    try {

      const result = await uploadContent(paperId, fileType, file, setUploadPercent);

      const fresh = await getContent(paperId, fileType);

      applyResult(result, fresh.content);

    } catch (e) {

      toast.error(e.message);

    } finally {

      setSaving(false);

      setUploadPercent(null);

    }

    return false; // 阻止 antd 自动上传

  }



  function download() {

    const ext = doc.data?.format === "html" ? "html" : "md";

    const blob = new Blob([draft], { type: "text/plain;charset=utf-8" });

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;

    link.download = `${paperId}-${fileType}.${ext}`;

    link.click();

    URL.revokeObjectURL(url);

  }



  // 预览防抖：技术追踪那类含数百行表格的长文档，每次按键都整篇重渲染会把输入拖慢；

  // 220ms 内的连续输入只渲染一次，肉眼仍是"跟着打字变"。

  const [previewSource, setPreviewSource] = useState("");

  useEffect(() => {

    const timer = setTimeout(() => setPreviewSource(draft), 220);

    return () => clearTimeout(timer);

  }, [draft]);



  // 预览与前台走**同一个渲染器**（D5）。imageBase 指向本论文的 assets 路由，

  // 与前台 `imageBase(id)` 同形 —— 后台看到的图和发布后看到的图必须是同一张。

  const previewHtml = useMemo(

    () =>

      render(previewSource, {

        format: doc.data?.format === "html" ? "html" : "markdown",

        imageBase: `/api/papers/${paperId}/assets/images`,

      }).html,

    [previewSource, doc.data, paperId]

  );



  // ---------------------------------------------------------------- 插图（§6.2）

  //

  // 三条路径最终都落到同一个 `insertAtCursor()`：按钮插到光标处、拖拽插到松手位置、

  // 粘贴/拖入外部文件则先上传再插。行为统一，用户不必记住哪条路径有什么例外。



  const insertAsset = useCallback(

    (asset, at) => {

      const editor = editorRef.current;

      if (!editor || !writable) return;

      const cursor = at ?? editor.getCursor();

      const range = editor.insertAtCursor(snippetOf(asset, insertMode), { at: cursor });

      // 光标从没落进过文档时会插到文末，这时要说清楚它去哪了

      if (range && at == null && cursor === editor.docLength() && cursor > 0) {

        toast.info("已插到文末（正文中未定位光标）");

      }

    },

    [insertMode, writable, toast]

  );



  /** 拖入 / 粘贴外部图片：先占位、上传成功后原地换成正式引用 */

  const uploadAndInsert = useCallback(

    async (files, at) => {

      const editor = editorRef.current;

      if (!editor || !writable) return;

      const marks = files.map((f) => uploadingMark(f.name));

      editor.insertAtCursor(marks.join("\n\n"), { at });

      try {

        const result = await uploadAssets(paperId, files);

        const byName = Object.fromEntries((await listAssets(paperId)).map((a) => [a.name, a]));

        result.saved.forEach((name, n) => {

          const asset = byName[name];

          if (asset) editor.replaceFirst(marks[n], snippetOf(asset, insertMode));

        });

        // 上传失败的占位符留在正文里让人看见，不静默清掉

        onAssetsChanged?.();

        toast.success(`已插入 ${result.saved.length} 张图片`);

      } catch (e) {

        marks.forEach((mark) => editor.replaceFirst(mark, `<!-- 上传失败：${e.message} -->`));

        toast.error(e.message);

      }

    },

    [paperId, insertMode, writable, toast, onAssetsChanged]

  );



  return (

    <>

      <div className="editor-bar">

        <Space size={8} wrap>

          <Button icon={<ArrowLeftOutlined />} onClick={onBack}>

            返回文件清单

          </Button>

          <Typography.Text strong>{doc.data?.label || "加载中…"}</Typography.Text>

          <Typography.Text type="secondary">

            {doc.data

              ? doc.data.exists

                ? `v${doc.data.version} · ${doc.data.file_name}`

                : "尚未生成，可直接人工撰写或导入文件"

              : ""}

          </Typography.Text>

          {dirty && <Tag color="warning">未保存</Tag>}

        </Space>





      </div>



      {uploadPercent !== null && (

        <Progress percent={uploadPercent} size="small" style={{ marginBottom: 10 }} />

      )}



      {doc.loading && <Loading />}

      {doc.error && <ErrorRetry error={doc.error} onRetry={loadDoc} />}



      {doc.data && (

        <>

          <MarkdownWorkspace editorRef={editorRef} documentKey={`${paperId}-${fileType}`} value={draft} onChange={setDraft}

            mode={mode} onModeChange={setMode} format={doc.data.format} readOnly={!writable} dirty={dirty} saving={saving} onSave={save}

            onAssets={() => setRailOpen(v => !v)} onDownload={download}

            onImport={() => { const input = document.createElement("input"); input.type = "file"; input.accept = doc.data.format === "html" ? ".html,.htm" : ".md,.markdown,.txt"; input.onchange = () => { if (input.files[0]) importFile(input.files[0]); }; input.click(); }}

            insertMode={insertMode} onInsertModeChange={setInsertMode} onDropAsset={insertAsset} onDropFiles={uploadAndInsert} onPasteFiles={uploadAndInsert}

            preview={fileType === "citation_md"

              ? <CitationReport content={previewSource} reference={citationReference} />

              : <div className="markdown-body" dangerouslySetInnerHTML={{ __html: previewHtml }} />}

            rail={railOpen && <AssetRail paperId={paperId} writable={writable} refreshKey={assetsKey} onInsert={insertAsset} onCopyPath={asset => toast.info(asset.path)} />}

          />

        </>

      )}



      <Alert

        type="info"

        showIcon

        style={{ marginTop: 14 }}

        title="保存后：该件版本 +1、旧红线结论作废并重新入队校验；已发布内容会立即下架回草稿，需重新提交审核。"

      />

    </>

  );

}

