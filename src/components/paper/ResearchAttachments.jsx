import { useCallback, useEffect, useState } from "react";
import { Alert, Button, Card, Empty, Space } from "antd";
import { researchApi } from "../../api/research.js";

export default function ResearchAttachments({ paperId }) {
  const [items, setItems] = useState([]);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    setError("");
    researchApi.paperAttachments(paperId).then(setItems).catch((e) => setError(e.message));
  }, [paperId]);
  useEffect(load, [load]);
  return <Card title="科研工具附件" size="small" extra={<Button size="small" onClick={load}>刷新</Button>}>
    <p style={{ color: "#718096" }}>私有报告，独立于公开资料包；下载包包含正文及图片。</p>
    {error && <Alert type="error" title={error} />}
    {items.length ? items.map((item) => <div key={item.id} style={{ margin: "12px 0" }}><Space wrap><span>{item.title} · v{item.content_version}</span><Button size="small" onClick={() => researchApi.downloadPaperAttachment(paperId, item.id).catch((e) => setError(e.message))}>下载文件包</Button></Space></div>) : !error && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无科研附件" />}
  </Card>;
}
