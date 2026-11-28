import { useEffect, useState } from "react";
import { Alert, Button, Empty, Modal, Space, Spin, Tag } from "antd";
import ResearchForm from "../../../shared/research/ResearchForm.jsx";
import ResearchDetail from "../../../shared/research/ResearchDetail.jsx";
import { PAPER_TOOLS } from "../../../shared/research/paperTools.js";
import { STATUS_LABELS, STAGES, TOOL_LABELS } from "../../../shared/research/model.js";
import { researchApi } from "../../api/research.js";
import "@shared/research/research.css";

export default function PaperResearchDialog({ selection, paperId, paperVersion, user, onSelect, onClose, onCreated, onAdopted, writable }) {
  const [tool, setTool] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [tasks, setTasks] = useState([]);
  const toolId = selection?.tool;
  const taskId = selection?.taskId;
  useEffect(() => {
    setTool(null); setError(""); setHistory(false); setBusy(false); setTasks([]);
    if (!toolId) return;
    const controller = new AbortController();
    researchApi.tools().then((tools) => { if (!controller.signal.aborted) setTool(tools.find((item) => item.id === toolId)); })
      .catch((e) => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [toolId]);
  useEffect(() => {
    if (!toolId || !history) return;
    const controller = new AbortController();
    setHistoryLoading(true);
    researchApi.list({ paper_id: paperId, tool: toolId, page_size: 100 }, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setTasks(data.items); })
      .catch((e) => { if (!controller.signal.aborted) setError(e.message); })
      .finally(() => { if (!controller.signal.aborted) setHistoryLoading(false); });
    return () => controller.abort();
  }, [toolId, paperId, history, taskId]);
  if (!selection || !PAPER_TOOLS[toolId]) return null;
  const target = PAPER_TOOLS[toolId];
  return <Modal title={`${target.sequence} ${target.label} · ${TOOL_LABELS[toolId]}`} open width={1100}
    footer={null} destroyOnHidden mask={{ closable: false }} closable={!busy} keyboard={!busy}
    onCancel={() => { if (!dirty || window.confirm("有尚未保存的修改，确认关闭？")) onClose(); }}>
    {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} />}
    {taskId ? <ResearchDetail key={taskId} id={taskId} api={researchApi} user={user}
      allowPaperAdoption={writable} paperTarget={{ paperId, version: paperVersion }} onPaperAdopted={onAdopted}
      onDirtyChange={setDirty} onBusyChange={setBusy}
      onBack={() => { setHistory(true); onSelect({ tool: toolId, taskId: null }); }} /> : <>
      <Alert type="info" showIcon title="生成期间保留现有文档，预览后确认采用才会替换。" style={{ marginBottom: 16 }} />
      <Space style={{ marginBottom: 20 }}><Button disabled={busy} type={!history ? "primary" : "default"} onClick={() => setHistory(false)}>新建生成</Button><Button disabled={busy} type={history ? "primary" : "default"} onClick={() => setHistory(true)}>生成记录 / 查看进度</Button></Space>
      {history ? historyLoading ? <Spin /> : tasks.length ? <div className="research-history">{tasks.map((task) => <div className="research-history-row" key={task.id}>
        <div><strong>{task.title || "正在识别论文"}</strong><small>{STAGES[task.stage] || task.stage}</small></div>
        <Tag>{STATUS_LABELS[task.status] || task.status}</Tag><time>{new Date(task.created_at).toLocaleString("zh-CN", { hour12: false })}</time>
        <Button onClick={() => onSelect({ tool: toolId, taskId: task.id })}>{task.status === "waiting_input" ? "确认方案" : "查看进度 / 预览"}</Button>
      </div>)}</div> : <Empty description="这篇论文暂无此工具的生成记录" />
        : tool && writable ? <ResearchForm key={`${paperId}-${toolId}`} tool={tool} api={researchApi} paperId={paperId}
          onBusyChange={setBusy} onCreated={(task) => { onCreated(task); onSelect({ tool: toolId, taskId: task.id }); }} />
          : !writable ? <Alert type="info" title="只读模式，可查看生成记录。" /> : !error && <Spin style={{ display: "block", margin: 40 }} />}
    </>}
  </Modal>;
}
