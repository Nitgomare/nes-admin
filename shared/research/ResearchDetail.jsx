import { withoutTechnologyDateColumn } from "./technologyColumns.js";
import "./tracking-template.css";
import CitationReport from "./CitationReport.jsx";
import { useEffect, useMemo, useState } from "react";
import { Alert, Button, Card, Checkbox, Descriptions, Input, Space, Spin, Tag } from "antd";
import MarkdownEditor from "../editor/MarkdownEditor.jsx";
import { render } from "../markdown/index.js";
import { exportChoices, shouldPoll, STATUS_LABELS, STAGES, TOOL_LABELS } from "./model.js";
import { paperAdoption } from "./paperTools.js";
import { loadImages } from "./imageLoader.js";

function displayReportText(task) {
  if (task?.tool !== "review" || !task.text) return task?.text || "";
  return task.text.replace(/\[\s*\d+\s*(?:[,，;；、–—-]\s*\d+\s*)*\]/g, "");
}

function useImages(api, task, content = "") {
  const [urls, setUrls] = useState({});
  const [failed, setFailed] = useState(0);
  const [retry, setRetry] = useState(0);
  const previewVersion = Math.max(0, ...(task?.assets || []).filter((asset) => asset.role === "figure_preview").map((asset) => asset.content_version || 0));
  const assetIds = (task?.assets || [])
    .filter((asset) => task?.status === "waiting_input"
      ? asset.role === "figure_preview" && (asset.content_version || 0) === previewVersion
      : asset.role === "figure")
    .map((asset) => asset.id);
  const referencedIds = [...String(content || "").matchAll(/(?:^|[(/])assets\/([a-f0-9]{32})(?=$|[)\s"'])/gim)]
    .map((match) => match[1]);
  const ids = [...new Set([...assetIds, ...referencedIds])].sort().join(",");
  const id = task?.id;
  useEffect(() => {
    setUrls({}); setFailed(0);
    if (!id || !ids) return;
    const controller = new AbortController();
    const allocated = [];
    loadImages(ids.split(","), (asset) => api.blob(id, asset, controller.signal), (asset, blob) => {
      const url = URL.createObjectURL(blob);
      allocated.push(url);
      setUrls((current) => ({ ...current, [asset]: url }));
    }, () => setFailed((count) => count + 1), controller.signal);
    return () => { controller.abort(); allocated.forEach((url) => URL.revokeObjectURL(url)); };
  }, [api, id, ids, retry]);
  return { urls, failed, reload: () => setRetry((value) => value + 1) };
}

function FigurePicker({ task, figures, images, selection, onChange }) {
  return <div className="research-figure-picker">
    <h3>选择报告图片（最多 3 张）</h3>
    {!task.model?.supports_images && <p className="research-muted">图片将插入评述，解读依据原论文正文和图注。</p>}
    <Checkbox.Group value={selection} onChange={onChange}>
      <div className="research-figure-grid">{figures.map((image) => {
        const index = Number(/figure-(\d+)/.exec(image.name)?.[1] || 1) - 1;
        const evidence = task.stats?.figures?.find((figure) => figure.index === index);
        const page = evidence?.page || /-p(\d+)/.exec(image.name)?.[1];
        return <div key={image.id} className="research-figure-option">
          {images[image.id] ? <img src={images[image.id]} alt={evidence?.caption || image.name} /> : <div className="research-figure-placeholder">图片加载中</div>}
          <Checkbox value={index} disabled={!selection.includes(index) && selection.length >= 3}>{evidence?.label || `抽取图片 ${index + 1}`}{page ? ` · 第 ${page} 页` : ""}</Checkbox>
          {evidence?.caption && <small>{evidence.caption}</small>}
        </div>;
      })}</div>
    </Checkbox.Group>
    <p className="research-muted">已选择 {selection.length} 张。优先选与核心论点最相关的图；未用于正文论证的图片不会附加在文末。不选图片将生成文字报告。</p>
  </div>;
}

export default function ResearchDetail({ id, api, user, onBack, onContribution, allowPaperAdoption = false, paperTarget, onPaperAdopted, onDirtyChange, onBusyChange }) {
  const [task, setTask] = useState(null);
  const [text, setText] = useState("");
  const [plan, setPlan] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState("preview");
  const [figureSelection, setFigureSelection] = useState([]);
  const { urls: images, failed: failedImages, reload: reloadImages } = useImages(api, task, text);
  const allPreviews = (task?.assets || []).filter((a) => a.role === "figure_preview");
  const latestPreviewVersion = Math.max(0, ...allPreviews.map((a) => a.content_version || 0));
  const previewFigures = allPreviews.filter((a) => (a.content_version || 0) === latestPreviewVersion).sort((a, b) => Number(/figure-(\d+)/.exec(a.name)?.[1]) - Number(/figure-(\d+)/.exec(b.name)?.[1]));
  const originalSelection = task?.options?.figure_mode === "none" ? [] : task?.options?.figures?.length ? task.options.figures : previewFigures.length ? [Number(/figure-(\d+)/.exec(previewFigures[0].name)?.[1] || 1) - 1] : [];
  const selectionDirty = task?.status === "waiting_input" && figureSelection.join(",") !== originalSelection.join(",");
  const dirty = Boolean(task && (text !== task.text || plan !== task.plan || selectionDirty));
  useEffect(() => { onDirtyChange?.(dirty); return () => onDirtyChange?.(false); }, [dirty, onDirtyChange]);
  useEffect(() => { onBusyChange?.(busy); return () => onBusyChange?.(false); }, [busy, onBusyChange]);
  const polling = shouldPoll(task);
  useEffect(() => {
    const controller = new AbortController();
    api.detail(id, controller.signal).then((data) => {
      const cleanedText = displayReportText(data);
      setTask(data); setText(cleanedText); setPlan(data.plan);
      if (cleanedText !== (data.text || "")) setNotice("预览已移除正文中的参考文献序号；保存修改后，下载文件也会同步更新。");
    }).catch((e) => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [api, id]);
  useEffect(() => {
    if (!polling) return;
    const controller = new AbortController();
    const timer = setInterval(() => api.detail(id, controller.signal).then((data) => {
      setTask(data);
    }).catch((e) => { if (!controller.signal.aborted) setError(e.message); }), 5000);
    return () => { clearInterval(timer); controller.abort(); };
  }, [api, id, polling]);
  useEffect(() => { if (task) setText(displayReportText(task)); }, [task?.id, task?.content_version]);
  useEffect(() => { if (task) setPlan(task.plan); }, [task?.id, task?.plan_version]);
  useEffect(() => { if (task) setFigureSelection(originalSelection); }, [task?.id, task?.plan_version]);
  useEffect(() => {
    if (!dirty) return;
    const handler = (event) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
  const html = useMemo(() => {
    let resolved = task?.tool === "tech" ? withoutTechnologyDateColumn(text) : text;
    Object.entries(images).forEach(([asset, url]) => { resolved = resolved.replaceAll(`assets/${asset}`, url); });
    return render(resolved).html;
  }, [text, images, task?.tool]);
  async function action(fn) {
    setBusy(true); setError(""); setNotice("");
    try { await fn(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function refresh() { const data = await api.detail(id); setTask(data); return data; }
  async function save(section) {
    const extra = section === "plan" ? { figures: figureSelection, figure_mode: figureSelection.length ? "selected" : "none" } : {};
    const data = await api.save(id, section, section === "content" ? task.content_version : task.plan_version, section === "content" ? text : plan, extra);
    setTask(data); setText(displayReportText(data)); setPlan(data.plan); setNotice("已保存"); return data;
  }
  async function download(format) {
    const item = await api.export(id, task.content_version, format);
    if (item.export_status === "succeeded") await api.download(id, item);
    else { setNotice("正在整理文件，完成后点击对应下载按钮即可下载。"); await refresh(); }
  }
  if (!task) return <><Button onClick={onBack}>返回工作台</Button>{error ? <Alert type="error" title={error} /> : <Spin style={{ display: "block", margin: 60 }} />}</>;
  const pendingExports = task.assets.filter((a) => a.role === "export" && a.content_version === task.content_version);
  const adoption = allowPaperAdoption ? paperAdoption(task, paperTarget) : null;
  return <>
    <Button onClick={() => { if (!dirty || window.confirm("有尚未保存的修改，确认离开？")) onBack(); }}>← 返回工作台</Button>
    <div className="research-heading"><div><span className="research-eyebrow">{TOOL_LABELS[task.tool]}</span><h1>{task.title}</h1></div><Tag color={task.status === "failed" ? "error" : task.status === "succeeded" ? "success" : "processing"}>{STATUS_LABELS[task.status]}</Tag></div>
    {error && <Alert type="error" showIcon title={error} role="alert" closable onClose={() => setError("")} />}
    {notice && <Alert type="info" showIcon title={notice} style={{ marginBottom: 16 }} />}
    {failedImages > 0 && <Alert type="warning" showIcon title={`${failedImages} 张图片暂时加载失败，其他图片可正常查看。`} action={<Button onClick={reloadImages}>重新加载图片</Button>} style={{ marginBottom: 16 }} />}
    <Card size="small" style={{ marginBottom: 20 }}><Descriptions column={{ xs: 1, sm: 3 }} size="small" items={[
      { key: "stage", label: "当前阶段", children: STAGES[task.stage] || task.stage },
      { key: "time", label: "创建时间", children: new Date(task.created_at).toLocaleString("zh-CN", { hour12: false }) },
      { key: "attempt", label: "执行次数", children: task.active_attempt },
      { key: "model", label: "使用模型", children: task.model?.model || (task.tool === "citation" ? "本地核验" : "待执行") },
      { key: "duration", label: "本次耗时", children: task.started_at ? `${Math.max(0, Math.round(((task.finished_at ? new Date(task.finished_at) : Date.now()) - new Date(task.started_at)) / 1000))} 秒` : "—" },
    ]} />{["queued", "running"].includes(task.status) && <p className="research-muted"><Spin size="small" />　任务将在后台继续，关闭页面后可从历史记录回来查看。</p>}</Card>
    {["failed", "canceled"].includes(task.status) && <Alert type={task.status === "canceled" ? "info" : "error"} showIcon title={task.status === "canceled" ? "任务已取消" : task.error_message || "生成失败"} description="原论文已保存，可直接重试，无需重新上传。" action={<Button loading={busy} onClick={() => action(async () => setTask(await api.retry(id)))}>重新生成</Button>} />}
    {task.stats?.stage_seconds && <details style={{ marginBottom: 16 }}><summary>查看各阶段执行耗时</summary><Space wrap>{Object.entries(task.stats.stage_seconds).map(([name, seconds]) => <Tag key={name}>{STAGES[name] || name}：{seconds} 秒</Tag>)}</Space></details>}
    {task.tool === "review" && task.status === "succeeded" && <div className="research-toolbar"><Button disabled={dirty || busy} loading={busy} onClick={() => {
      if (window.confirm("将重新解析原论文并进入选图步骤，确认图片后生成新版本。现有报告保留，是否继续？")) {
        action(async () => { setTask(await api.replan(id, task.content_version)); setMode("preview"); });
      }
    }}>重新选图生成</Button></div>}
    {task.status === "waiting_input" && <Card title="确认生成方案">
      <p className="research-muted">确认方案并勾选原论文图片，再生成图文评述。</p>
      <Input.TextArea aria-label="生成方案" rows={12} value={plan} onChange={(e) => setPlan(e.target.value)} />
      {previewFigures.length > 0
        ? <FigurePicker task={task} figures={previewFigures} images={images} selection={figureSelection} onChange={setFigureSelection} />
        : <p className="research-muted">未从此 PDF 中提取到可用图片，将依据原文生成文字报告。</p>}
      <Space style={{ marginTop: 16 }}>
        <Button loading={busy} onClick={() => action(() => save("plan"))}>保存方案</Button>
        <Button type="primary" loading={busy} onClick={() => action(async () => {
          const current = plan !== task.plan || selectionDirty ? await save("plan") : task;
          setTask(await api.resume(id, current.plan_version));
        })}>确认方案并生成正文</Button>
      </Space>
    </Card>}
    {task.content_version > 0 && <>
      <div className="research-toolbar"><Space wrap><Button type={mode === "preview" ? "primary" : "default"} onClick={() => setMode("preview")}>预览</Button><Button type={mode === "edit" ? "primary" : "default"} onClick={() => setMode("edit")}>编辑</Button><Button disabled={!dirty} loading={busy} onClick={() => action(() => save("content"))}>保存修改</Button><span className="research-muted">v{task.content_version}{dirty ? " · 有未保存修改" : " · 已保存"}</span></Space><Space wrap>{exportChoices(text).map((item) => <Button key={item.format} disabled={dirty || busy} onClick={() => action(() => download(item.format))}>下载 {item.label}</Button>)}</Space></div>
      {mode === "edit" ? <div className="research-edit-layout">
        <Card className="research-editor"><MarkdownEditor value={text} onChange={setText} onSave={() => action(() => save("content"))} /></Card>
        {task.tool === "citation" ? <CitationReport content={text} /> : <article aria-label="Markdown 实时预览" className={`research-preview markdown-body ${task.tool === "tech" ? "tracking-template" : task.tool === "review" ? "comment-template" : ""}`} dangerouslySetInnerHTML={{ __html: html }} />}
      </div> : task.tool === "citation" ? <CitationReport content={text} /> : <article className={`research-preview markdown-body ${task.tool === "tech" ? "tracking-template" : task.tool === "review" ? "comment-template comment-preview-wide" : ""}`} dangerouslySetInnerHTML={{ __html: html }} />}
      {pendingExports.map((item) => <div className="research-export" key={item.id}><span>{item.name}</span><span>{item.export_status === "succeeded" ? "已准备好" : item.export_status === "failed" ? item.error_message : "整理中…"}</span>{item.export_status === "succeeded" ? <Button size="small" disabled={busy} onClick={() => action(() => api.download(id, item))}>下载</Button> : item.export_status === "failed" ? <Button size="small" disabled={busy || dirty} onClick={() => action(() => download(item.name.split(".").pop()))}>重试导出</Button> : null}</div>)}
      {task.stats?.checkedCount != null && <Alert type="info" title={`已检查 ${task.stats.checkedCount} 篇 · 题录确认 ${task.stats.count} 篇 · 正文引文定位 ${task.stats.locatedCount} 处（无合并歧义 ${task.stats.unambiguousLocatedCount ?? task.stats.locatedCount} 处，合并编号 ${task.stats.groupedCitationCount ?? 0} 处） · 待核对 ${task.stats.suspectedCount} 篇 · 未匹配 ${task.stats.rejectedCount} 篇 · 候选题录未核实 ${task.stats.unverifiedMetadataCount ?? 0} 篇`} />}
      {task.stats?.verifiedCount != null && <p className="research-muted">题录核验 {task.stats.verifiedCount} 篇 · {task.stats.evidence}</p>}
      {adoption && <Card size="small" title={`采用到 ${adoption.sequence} ${adoption.label}`} style={{ marginTop: 24 }}>
        <p>先检查当前预览。确认采用后只替换这一份文档，引用图片一起保存，旧版本保留备份；已发布论文会下架回草稿，需重新提交审核。</p>
        <Space wrap><Button type="primary" loading={busy} disabled={dirty || busy || !adoption.available} onClick={() => {
          if (!window.confirm(`确认采用当前已保存的 v${task.content_version} 到${adoption.sequence}${adoption.label}？已发布论文将下架回草稿，需重新提交审核。`)) return;
          action(async () => {
            const result = await api.adopt(id, task.content_version, adoption.paperVersion);
            setNotice(result.message);
            await refresh();
            onPaperAdopted?.(result);
          });
        }}>{adoption.alreadyAdopted ? "此版本已采用" : "采用此结果"}</Button>
        {dirty && <span>请先保存当前修改，再采用。</span>}
        {!task.paper_generation_context && <span>此旧任务未记录论文文档基线，请新建生成；原结果仍可下载或保存附件。</span>}
        {(task.options?.language || "zh") !== "zh" && <span>英文报告可保存为附件；采用到此文档需生成中文报告。</span>}
        {task.assets.filter((asset) => asset.role === "paper_backup").map((asset) => <Button key={asset.id} disabled={busy} onClick={() => action(() => api.download(id, asset))}>下载采用前版本 · {asset.name}</Button>)}
        </Space>
      </Card>}
      {onContribution && Number(task.owner_id) === Number(user?.id) && <Card size="small" style={{ marginTop: 24 }}><Space wrap><Button type="primary" disabled={dirty || busy} onClick={() => action(async () => onContribution(await api.contribution(id, task.content_version)))}>转为投稿草稿</Button><span className="research-muted">正文与图片自动带入，补充署名后可提交审核。</span></Space></Card>}
      {task.source_paper_id && ["admin", "editor"].includes(user?.role) && <Card size="small" style={{ marginTop: 16 }}><Space wrap><Button disabled={dirty || busy} onClick={() => action(async () => { await api.attach(id, task.content_version, task.source_paper_version); setNotice("已保存到论文的私有科研附件，可在论文编辑页下载；不会自动发布。"); })}>保存为论文附件</Button><span className="research-muted">关联论文 {task.source_paper_id}，保留原有资料包。</span></Space></Card>}
      {task.attempts?.length > 0 && <details style={{ marginTop: 24 }}><summary>执行记录</summary>{task.attempts.map((item) => <p key={item.attempt}>第 {item.attempt} 次 · {STATUS_LABELS[item.status] || item.status}{item.details?.error ? ` · ${item.details.error}` : ""}{item.started_at && item.finished_at ? ` · ${Math.max(0, Math.round((new Date(item.finished_at) - new Date(item.started_at)) / 1000))} 秒` : ""}</p>)}</details>}
    </>}
  </>;
}
