import { useRef, useState } from "react";
import { render } from "../markdown/index.js";
import { Button, Segmented, Space, Typography } from "antd";
import { DownloadOutlined, PictureOutlined, SaveOutlined, UploadOutlined } from "@ant-design/icons";
import MarkdownEditor from "./MarkdownEditor.jsx";
import Toolbar from "./Toolbar.jsx";
import "./workspace.css";

// Shared complete editor: callers supply persistence and authorized asset access.
export default function MarkdownWorkspace({ editorRef, value = "", mode, onModeChange, readOnly, dirty, saving, onSave, onImport, onAssets, onDownload, preview, rail, insertMode, onInsertModeChange, documentKey, ...editorProps }) {
  const localRef = useRef(null);
  const [localMode, setLocalMode] = useState("split");
  const [localInsertMode, setLocalInsertMode] = useState("markdown");
  editorRef = editorRef || localRef;
  mode = mode || localMode;
  onModeChange = onModeChange || setLocalMode;
  insertMode = insertMode || localInsertMode;
  onInsertModeChange = onInsertModeChange || setLocalInsertMode;
  preview = preview ?? <div className="markdown-body" dangerouslySetInnerHTML={{__html:render(value,{format:editorProps.format || "markdown"}).html}} />;
  function download() {
    if (onDownload) return onDownload();
    const url = URL.createObjectURL(new Blob([value], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = editorProps.format === "html" ? "document.html" : "document.md"; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <section className="nes-markdown-workspace">
    <Space wrap size={8} className="nes-editor-actions">
      <Typography.Text type="secondary">{value ? value.split(/\n/).length : 0} 行 · {value.length} 字</Typography.Text>
      <Segmented value={mode} onChange={onModeChange} options={[{value:"edit",label:"编辑"},{value:"split",label:"分栏"},{value:"preview",label:"预览"}]} />
      {onAssets && <Button icon={<PictureOutlined />} onClick={onAssets}>图片资产</Button>}
      {!readOnly && onImport && <Button icon={<UploadOutlined />} onClick={onImport}>导入文件</Button>}
      <Button icon={<DownloadOutlined />} disabled={!value} onClick={download}>下载</Button>
      {!readOnly && onSave && <Button icon={<SaveOutlined />} type="primary" disabled={!dirty} loading={saving} onClick={onSave}>{dirty ? "保存（Ctrl+S）" : "已保存"}</Button>}
    </Space>
    {mode !== "preview" && <Toolbar editor={editorRef} disabled={readOnly} insertMode={insertMode} onInsertModeChange={onInsertModeChange} onPickImage={onAssets} />}
    <div className={`nes-editor-panes mode-${mode}${rail ? " with-rail" : ""}`}>
      <div className="nes-editor-input"><MarkdownEditor key={documentKey} ref={editorRef} value={value} readOnly={readOnly} onSave={onSave} {...editorProps} /></div>
      <div className="nes-editor-preview">{preview}</div>
      {rail && <div className="nes-editor-rail">{rail}</div>}
    </div>
  </section>;
}
