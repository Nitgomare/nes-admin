import { PictureOutlined } from "@ant-design/icons";
import { Button, Divider, Space, Tooltip } from "antd";

/**
 * Markdown 工具条（Plan 09 · §6.1）。
 *
 * 按钮**逐条对应 0820 反馈里渲染失败的语法**——`:::` 容器、`---` 分隔线、带前导竖线的
 * 表格、`<details>` 折叠块。反馈里那些失败大多不是渲染器一方的错：作者手打标记时漏了
 * 前导竖线、写成 `------`、容器名拼错。工具条把这些变成一次点击，从源头减少畸形标记。
 *
 * 每个动作最终都落到 `editor.wrapSelection` / `editor.insertBlock` 两个原语上，
 * 因此「有选区就包住选区、没选区就插模板并把光标停在该打字的地方」这条行为是统一的。
 */

const HEADING = [
  { key: "h2", label: "H2", prefix: "## ", hint: "二级标题（进目录）" },
  { key: "h3", label: "H3", prefix: "### ", hint: "三级标题（进目录）" },
];

const TABLE_TEMPLATE =
  "| 列 1 | 列 2 | 列 3 |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |";

const DETAILS_TEMPLATE =
  '<details><summary><h3 style="display: inline;">标题</h3></summary>\n\n正文\n\n</details>';

export default function Toolbar({ editor, disabled, insertMode, onInsertModeChange, onPickImage }) {
  const run = (fn) => () => {
    if (disabled) return;
    fn();
    editor.current?.focus();
  };

  const wrap = (before, after = before, placeholder = "文字") =>
    run(() => editor.current?.wrapSelection(before, after, placeholder));
  const block = (text, options) => run(() => editor.current?.insertBlock(text, options));
  const prefix = (mark) => run(() => editor.current?.prefixLines(mark));

  return (
    <Space size={2} wrap className="md-toolbar">
      {HEADING.map((h) => (
        <Tooltip key={h.key} title={h.hint}>
          <Button size="small" type="text" disabled={disabled} onClick={prefix(h.prefix)}>
            {h.label}
          </Button>
        </Tooltip>
      ))}

      <Divider orientation="vertical" />

      <Tooltip title="加粗 Ctrl+B">
        <Button size="small" type="text" disabled={disabled} onClick={wrap("**")}>
          <strong>B</strong>
        </Button>
      </Tooltip>
      <Tooltip title="斜体 Ctrl+I">
        <Button size="small" type="text" disabled={disabled} onClick={wrap("*")}>
          <em>I</em>
        </Button>
      </Tooltip>
      <Tooltip title="行内代码">
        <Button size="small" type="text" disabled={disabled} onClick={wrap("`", "`", "code")}>
          {"</>"}
        </Button>
      </Tooltip>

      <Divider orientation="vertical" />

      <Tooltip title="无序列表">
        <Button size="small" type="text" disabled={disabled} onClick={prefix("- ")}>
          ≔
        </Button>
      </Tooltip>
      <Tooltip title="有序列表">
        <Button size="small" type="text" disabled={disabled} onClick={prefix("1. ")}>
          1.
        </Button>
      </Tooltip>
      <Tooltip title="引用">
        <Button size="small" type="text" disabled={disabled} onClick={prefix("> ")}>
          ❝
        </Button>
      </Tooltip>

      <Divider orientation="vertical" />

      <Tooltip title="表格（自动补齐前导竖线 —— 缺它整张表会塌成一段文字）">
        <Button size="small" type="text" disabled={disabled} onClick={block(TABLE_TEMPLATE)}>
          ▦
        </Button>
      </Tooltip>
      <Tooltip title="代码块">
        <Button
          size="small"
          type="text"
          disabled={disabled}
          onClick={block("```\n\n```", { cursorLine: 1 })}
        >
          ▤
        </Button>
      </Tooltip>
      <Tooltip title="公式块 $$">
        <Button
          size="small"
          type="text"
          disabled={disabled}
          onClick={block("$$\n\n$$", { cursorLine: 1 })}
        >
          ∑
        </Button>
      </Tooltip>
      <Tooltip title="分隔线（写成 --- 才会渲染成横线，`------` 也可以）">
        <Button size="small" type="text" disabled={disabled} onClick={block("---")}>
          —
        </Button>
      </Tooltip>
      <Tooltip title="::: 容器（如 :::color4，需与前台样式约定的类名一致）">
        <Button
          size="small"
          type="text"
          disabled={disabled}
          onClick={block(":::color4\n\n:::", { cursorLine: 1 })}
        >
          ⬚
        </Button>
      </Tooltip>
      <Tooltip title="折叠块 <details>">
        <Button size="small" type="text" disabled={disabled} onClick={block(DETAILS_TEMPLATE)}>
          ▸
        </Button>
      </Tooltip>

      <Divider orientation="vertical" />

      <Tooltip title="链接">
        <Button
          size="small"
          type="text"
          disabled={disabled}
          onClick={run(() => editor.current?.wrapSelection("[", "](https://)", "链接文字"))}
        >
          🔗
        </Button>
      </Tooltip>
      <Tooltip title="插图（从右侧「图片资产」选，或直接把图拖进编辑区）">
        <Button size="small" type="text" disabled={disabled} onClick={onPickImage}>
          <PictureOutlined />
        </Button>
      </Tooltip>

      <Divider orientation="vertical" />

      {/* 插图片段两种形态：纯 Markdown 简洁，<figure> 带图注（正式排版用） */}
      <Tooltip title="插图片段形态：Markdown 简洁 / figure 带图注">
        <Button
          size="small"
          type="text"
          onClick={() => onInsertModeChange(insertMode === "figure" ? "markdown" : "figure")}
        >
          {insertMode === "figure" ? "figure" : "md"}
        </Button>
      </Tooltip>
    </Space>
  );
}
