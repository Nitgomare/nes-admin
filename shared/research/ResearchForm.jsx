import { useRef, useState } from "react";
import { Alert, Button, Checkbox, Collapse, Form, Input, Select, Space, Upload } from "antd";
import { submissionIssue } from "./model.js";

export default function ResearchForm({ tool, api, onCreated, onBusyChange, paperId = "" }) {
  const [source, setSource] = useState([]);
  const [citing, setCiting] = useState([]);
  const [options, setOptions] = useState({ language: "zh", depth: "standard", focus: "", category_count: null, confirm_plan: tool.id === "review", figures: [], figure_mode: "auto" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Idempotency keys are opaque; getRandomValues also works on HTTP IP deployments.
  const requestKey = useRef(crypto.getRandomValues(new Uint32Array(4)).join("-"));
  function change(fn) { requestKey.current = crypto.getRandomValues(new Uint32Array(4)).join("-"); fn(); setError(""); }
  function option(key, value) { change(() => setOptions((old) => ({ ...old, [key]: value }))); }
  async function submit() {
    const original = source[0]?.originFileObj;
    const candidates = citing.map((f) => f.originFileObj);
    const issue = submissionIssue({ tool: tool.id, source: original, citing: candidates, paperId });
    if (issue) return setError(issue);
    setBusy(true); onBusyChange?.(true); setError("");
    try {
      const form = new FormData();
      form.append("tool", tool.id);
      form.append("options", JSON.stringify(options));
      if (paperId) form.append("paper_id", paperId);
      else form.append("source", original);
      candidates.forEach((file) => form.append("citing", file));
      const result = await api.create(form, requestKey.current);
      onCreated(result);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); onBusyChange?.(false); }
  }
  return <Form layout="vertical" onFinish={submit} disabled={busy}>
    <p>{tool.description}</p>
    {paperId ? <Alert type="info" showIcon title={`使用论文库原文：${paperId}`} style={{ marginBottom: 16 }} /> : <Form.Item label="原论文 PDF" required extra="上传文字版 PDF，最大 50 MiB；暂不支持扫描件。">
      <Upload accept=".pdf" maxCount={1} fileList={source} beforeUpload={() => false} onChange={({ fileList }) => change(() => setSource(fileList))}><Button>选择原论文</Button></Upload>
    </Form.Item>}
    {tool.id === "citation" && <Form.Item label="引用该论文的候选论文" required extra="支持多份 PDF 或 ZIP，最多 50 篇 PDF，上传合计不超过 100 MiB。工具会核验实际引用，未匹配文件单独列出。">
      <Upload accept=".pdf,.zip" multiple fileList={citing} beforeUpload={() => false} onChange={({ fileList }) => change(() => setCiting(fileList))}><Button>选择引用论文 PDF／ZIP</Button></Upload>
    </Form.Item>}
    {tool.id === "review" && <Form.Item label="生成步骤"><Checkbox checked={options.confirm_plan} onChange={(e) => option("confirm_plan", e.target.checked)}>先确认方案并选择原论文图片，再生成评述</Checkbox></Form.Item>}
    {tool.id === "tech" && <>
      <Form.Item label="自定义关键词/研究方向（选填）" extra="可输入多个关键词或方向，用逗号、顿号或换行分隔；留空时由 AI 根据原论文确定主题。">
        <Input.TextArea value={options.focus} maxLength={500} autoSize={{ minRows: 2, maxRows: 4 }} placeholder="例如：储能材料、工程应用、近年方法" onChange={(e) => option("focus", e.target.value)} />
      </Form.Item>
      <Form.Item label="分类数量（选填）" extra="指定 AI 按此数量组织分类；留空时由 AI 自动决定（通常 3–6 类）。">
        <Select value={options.category_count} onChange={(v) => option("category_count", v)} allowClear placeholder="AI 自动决定分类数量" options={Array.from({ length: 10 }, (_, i) => ({ value: i + 1, label: `${i + 1} 类` }))} />
      </Form.Item>
    </>}
    <Collapse ghost items={[{ key: "advanced", label: "高级选项", children: <>
      <Form.Item label="输出语言"><Select value={options.language} onChange={(v) => option("language", v)} options={[{ value: "zh", label: "中文" }, { value: "en", label: "English" }]} /></Form.Item>
      {tool.id !== "citation" && <Form.Item label="报告深度"><Select value={options.depth} onChange={(v) => option("depth", v)} options={[...(tool.id === "review" ? [{ value: "brief", label: "简洁" }] : []), { value: "standard", label: "标准（推荐）" }, { value: "deep", label: "深入" }]} /></Form.Item>}
      {tool.id === "review" && <><Form.Item label="图片模式"><Select value={options.figure_mode} onChange={(v) => option("figure_mode", v)} options={[{ value: "auto", label: "使用原论文图片（可在确认方案时选择）" }, { value: "none", label: "仅生成文字评述" }]} /></Form.Item><p className="research-muted">文字模型也可插入原论文图片，解读仅依据论文正文和图注。</p></>}
    </> }]} />
    {error && <Alert type="error" showIcon title={error} role="alert" style={{ margin: "16px 0" }} />}
    {!tool.available && <Alert type="warning" showIcon title={tool.reason} style={{ margin: "16px 0" }} />}
    <Space style={{ marginTop: 20 }}><Button type="primary" htmlType="submit" loading={busy} disabled={!tool.available}>开始生成</Button><span className="research-muted">文件自动保存，离开页面后任务继续</span></Space>
  </Form>;
}
