import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Button, Card, Empty, Input, Modal, Pagination, Popconfirm, Segmented, Select, Space, Spin, Tag } from "antd";
import ResearchForm from "./ResearchForm.jsx";
import ResearchDetail from "./ResearchDetail.jsx";
import { isActive, STATUS_LABELS, STAGES, TOOL_LABELS } from "./model.js";
import { taskLabel, formatElapsed } from "./queueView.js";
import { PAPER_TOOLS } from "./paperTools.js";
import { readListMemory, saveListMemory } from "../listMemory.js";
import { useListScroll } from "../useListScroll.js";
import "./research.css";

const TOOL_ICON_PATHS = [
  "M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6 2.1 2.1m0-12.8-2.1 2.1m-8.6 8.6-2.1 2.1M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z",
  "M4 19V5m0 14h16M7 15l4-4 3 2 6-7",
  "M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v5H4zM14 15h6v5h-6z",
];

export default function ResearchWorkbench({ api, user, taskId, onOpen, onBack, onContribution, admin = false, paperId = "", initialFilters = {}, onPaper }) {
  const [tools, setTools] = useState([]);
  const [selected, setSelected] = useState(null);
  const memoryKey = `nes.research.queue.${admin ? "admin" : "web"}.${user?.id}`;
  const [filters, setFilters] = useState(() => Object.keys(initialFilters).length
    ? { tool: "", status: "", page: 1, page_size: 12, ...initialFilters }
    : readListMemory(sessionStorage, memoryKey, { tool: "", status: "", page: 1, page_size: 12 }));
  const requestVersion = useRef(0);
  const writable = !admin || user?.permissions?.research_tools?.includes("write");
  const [actingId, setActingId] = useState("");
  useEffect(() => { saveListMemory(sessionStorage, memoryKey, filters); }, [memoryKey, filters]);
  const [data, setData] = useState({ items: [], total: 0, counts: {} });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  useListScroll(`${memoryKey}.scroll`, !loading && !taskId);
  useEffect(() => { let alive = true; api.tools().then((items) => { if (alive) setTools(items); }).catch((e) => { if (alive) setError(e.message); }); return () => { alive = false; }; }, [api]);
  const load = useCallback(async (signal) => {
    const version = ++requestVersion.current;
    try { const result = await api.list(filters, signal); if (!signal?.aborted && version === requestVersion.current) { setData(result); setError(""); } }
    catch (e) { if (!signal?.aborted) setError(e.message); }
    finally { if (!signal?.aborted) setLoading(false); }
  }, [api, filters]);
  useEffect(() => { if (taskId) return; const controller = new AbortController(); setLoading(true); load(controller.signal); return () => controller.abort(); }, [load, taskId]);
  useEffect(() => { if (taskId) return; const controller = new AbortController(); const timer = setInterval(() => load(controller.signal), 5000); return () => { clearInterval(timer); controller.abort(); }; }, [load, taskId]);
  async function taskAction(item, action) {
    setActingId(item.id); setError("");
    try { await api[action](item.id); await load(); }
    catch (e) { setError(e.message); }
    finally { setActingId(""); }
  }

  /**
   * 一键推进「待选图」任务：取默认选图 → 保存方案 → 继续生成。
   *
   * 原流程要点开详情、勾图、保存、再点继续，四步才能推进一篇；
   * 批量场景下这几乎是全部工作量。这里用与详情页相同的默认策略
   * （默认选前 3 张预览图）一步完成，用户后续仍可在详情页改选。
   */
  const [bulkAdvancing, setBulkAdvancing] = useState(false);
  const [bulkProgress, setBulkProgress] = useState(null);
  async function advanceOne(item) {
    const detail = await api.detail(item.id);
    const previews = (detail.assets || []).filter((a) => a.role === "figure_preview");
    const indices = [...new Set(previews.map((a) => Number(/figure-(\d+)/.exec(a.name)?.[1] || 1) - 1))]
      .filter((n) => n >= 0)
      .sort((a, b) => a - b)
      .slice(0, 3);
    const saved = await api.save(
      item.id,
      "plan",
      detail.plan_version,
      detail.plan,
      { figures: indices, figure_mode: indices.length ? "selected" : "none" },
    );
    await api.resume(item.id, saved.plan_version);
    return indices;
  }
  async function advanceAllWaiting() {
    const targets = data.items.filter((x) => x.status === "waiting_input");
    if (!targets.length) return;
    setBulkAdvancing(true);
    setBulkProgress({ done: 0, total: targets.length, failed: [] });
    const failed = [];
    for (let i = 0; i < targets.length; i += 1) {
      const item = targets[i];
      try {
        await advanceOne(item);
      } catch (e) {
        failed.push(`${item.source_paper_title || item.id}：${e.message}`);
      }
      setBulkProgress({ done: i + 1, total: targets.length, failed });
    }
    setBulkAdvancing(false);
    await load();
    if (failed.length) setError(`${failed.length} 个任务未能一键推进：${failed.slice(0, 3).join("；")}`);
  }
  /** 一键重试所有失败任务（常见于模型输出被截断，重试通常能过） */
  async function retryAllFailed() {
    const targets = data.items.filter((x) => x.status === "failed");
    if (!targets.length) return;
    setBulkAdvancing(true);
    setBulkProgress({ done: 0, total: targets.length, failed: [] });
    const failed = [];
    for (let i = 0; i < targets.length; i += 1) {
      try { await api.retry(targets[i].id); }
      catch (e) { failed.push(`${targets[i].source_paper_title || targets[i].id}：${e.message}`); }
      setBulkProgress({ done: i + 1, total: targets.length, failed });
    }
    setBulkAdvancing(false);
    await load();
    if (failed.length) setError(`${failed.length} 个任务未能重试：${failed.slice(0, 3).join("；")}`);
  }

  /**
   * 批量采用：把「已生成成功但尚未采用」的结果写入论文文档。
   *
   * 采用要求传入论文当前版本号，而每采用一次版本就 +1，
   * 因此每篇必须重新读一次论文详情，不能复用列表里的旧版本号——
   * 否则会因版本不一致被后端拒绝（「这份文档在生成期间已修改」）。
   */
  const [bulkAdopting, setBulkAdopting] = useState(false);
  const [adoptResult, setAdoptResult] = useState(null);
  const [selectedTaskIds, setSelectedTaskIds] = useState([]);

  /**
   * 列表视图的「可采纳」判据。
   *
   * 列表接口不返回 paper_generation_context / paper_result（只有详情接口返回），
   * 所以这里只能按列表已有的字段粗筛；真正的准入条件在 adoptTasks 里
   * 拉详情后再精确校验一次，避免把不可采纳的项误报为成功。
   */
  function canAdopt(item) {
    return Boolean(
      PAPER_TOOLS[item.tool] &&
      item.status === "succeeded" &&
      item.content_version > 0 &&
      item.source_paper_id &&
      (item.options?.language || "zh") === "zh",
    );
  }

  async function adoptTasks(items) {
    if (!items.length) return;
    setBulkAdopting(true);
    setAdoptResult(null);
    const ok = [];
    const skipped = [];
    const failed = [];
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      try {
        const detail = await api.detail(item.id);
        // 详情里才有 pgc / paper_result：这两项决定是否真的能采用
        const adopted = detail.paper_result?.content_version === detail.content_version;
        if (
          !PAPER_TOOLS[detail.tool] ||
          detail.status !== "succeeded" ||
          detail.content_version < 1 ||
          !detail.source_paper_id ||
          !detail.paper_generation_context ||
          adopted
        ) {
          skipped.push(detail);
          continue;
        }
        const paperVersion = await api.paperVersion(detail.source_paper_id);
        if (!Number.isInteger(paperVersion) || paperVersion <= 0) {
          skipped.push(detail);
          continue;
        }
        await api.adopt(detail.id, detail.content_version, paperVersion);
        ok.push(detail);
      } catch (e) {
        failed.push({ item, msg: e.message });
      }
      setBulkProgress({ done: i + 1, total: items.length, failed: [] });
    }
    setBulkAdopting(false);
    setSelectedTaskIds([]);
    setAdoptResult({ ok: ok.length, skipped: skipped.length, failed });
    await load();
  }

  async function adoptAllAdoptable() {
    const targets = data.items.filter(canAdopt);
    await adoptTasks(targets);
  }
  function filter(key, value) { setFilters((old) => ({ ...old, [key]: value, page: 1 })); }
  async function deleteTask(item) {
    setDeletingId(item.id);
    setError("");
    try {
      await api.remove(item.id);
      const remaining = data.items.filter((task) => task.id !== item.id);
      setData((current) => ({ ...current, items: current.items.filter((task) => task.id !== item.id), total: Math.max(0, current.total - 1) }));
      if (!remaining.length && filters.page > 1) setFilters((current) => ({ ...current, page: current.page - 1 }));
    } catch (e) {
      setError(e.message || "删除失败，请稍后重试");
    } finally {
      setDeletingId("");
    }
  }
  if (taskId) return <div className="research-workbench"><ResearchDetail key={taskId} id={taskId} api={api} user={user} onBack={onBack} onContribution={onContribution} allowPaperAdoption={admin && writable} /></div>;
  const adoptableCount = data.items.filter(canAdopt).length;
  // 工具卡片默认折叠：批量处理已有任务时不需要它们，展开只保留给「新建任务」场景
  const [toolsOpen, setToolsOpen] = useState(false);
  return <div className="research-workbench">
    <div className="research-heading"><div><h1>AI 生成任务队列</h1></div></div>
    {error && <Alert type="error" showIcon title={error} action={<Button onClick={() => load()}>重试</Button>} style={{ marginBottom: 20 }} />}
    {(paperId || filters.paper_id) && <Alert type="info" showIcon title={`当前论文 ${filters.paper_id || paperId}，显示该论文的生成任务`} action={<Button onClick={() => filter("paper_id", "")}>查看全部论文任务</Button>} style={{ marginBottom: 20 }} />}
    <div className="research-tools-toggle" style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: toolsOpen ? 12 : 4 }}>
      <Button size="small" onClick={() => setToolsOpen((v) => !v)}>
        {toolsOpen ? "收起新建入口" : "新建生成任务"}
      </Button>
      {!toolsOpen && <span className="research-muted">评述 / 技术追踪 / 文献追踪</span>}
    </div>
    {toolsOpen && (
      <div className="research-tools">{tools.map((tool, index) => <Card key={tool.id} className="research-tool"><span className="research-tool-icon" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={TOOL_ICON_PATHS[index % TOOL_ICON_PATHS.length]} /></svg></span><h2>{tool.name}</h2><p>{tool.description}</p><div className="research-tool-footer"><span className="research-muted">{tool.id === "citation" ? "原论文＋引用候选论文" : "一篇 PDF 即可开始"}</span><Button type="primary" disabled={!writable} onClick={() => setSelected(tool)}>开始使用</Button></div></Card>)}</div>
    )}
    <div className="research-history-heading"><h2>{admin && user?.role === "admin" ? "全站生成记录" : "我的生成记录"}</h2><Button onClick={() => load()}>刷新</Button></div>
    {(() => {
      // 整体进度：把各状态计数聚合成一条可读的进度线，避免用户只能翻列表估摸总量
      const c = data.counts || {};
      const done = c.succeeded || 0;
      const active = (c.running || 0) + (c.queued || 0);
      const waiting = c.waiting_input || 0;
      const failed = c.failed || 0;
      const total = done + active + waiting + failed + (c.canceled || 0);
      if (!total) return null;
      const pct = Math.round((done / total) * 100);
      return (
        <div style={{ marginBottom: 12 }}>
          <div className="research-muted" style={{ marginBottom: 4 }}>
            整体进度：已完成 {done} / {total}（{pct}%）
            {active ? ` · 进行中 ${active}` : ""}
            {waiting ? ` · 待选图 ${waiting}` : ""}
            {failed ? ` · 失败 ${failed}` : ""}
          </div>
          <div style={{ height: 6, background: "#eef0f3", borderRadius: 3, overflow: "hidden" }}>
            <div
              style={{
                width: `${pct}%`, height: "100%",
                background: "#168cff", transition: "width .3s",
              }}
            />
          </div>
        </div>
      );
    })()}
    <p className="research-muted">最多同时运行 {data.concurrency || 2} 个任务（每位用户），最多排队 {data.queue_limit || 3} 个。待选图不占运行名额；取消会阻止结果写回，正在进行的模型请求可能稍后结束。</p>
    <Space wrap style={{ marginBottom: 16 }}>
      {Object.entries(STATUS_LABELS).map(([status, label]) => <Button key={status} type={filters.status === status ? "primary" : "default"} onClick={() => filter("status", filters.status === status ? "" : status)}>{label} {data.counts?.[status] || 0}</Button>)}
    </Space>
    <Space wrap style={{ marginBottom: 20 }}>
      <Segmented aria-label="任务工具分组" value={filters.tool} onChange={(value) => filter("tool", value)} options={[{ value: "", label: "全部任务" }, ...Object.entries(TOOL_LABELS).map(([value, label]) => ({ value, label }))]} />
      <Select aria-label="筛选任务状态" value={filters.status} style={{ width: 180 }} onChange={(v) => filter("status", v)} options={[{ value: "", label: "全部状态" }, ...Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }))]} />
      {admin && user?.role === "admin" && <Input.Search aria-label="按用户编号筛选" placeholder="用户编号" allowClear style={{ width: 170 }} onSearch={(v) => filter("owner_id", /^\d+$/.test(v) ? v : "")} />}
    </Space>
    {(data.counts?.waiting_input > 0 || data.counts?.failed > 0 || adoptableCount > 0) && (
      <Space wrap style={{ marginBottom: 16 }}>
        {data.counts?.waiting_input > 0 && (
          <Button type="primary" loading={bulkAdvancing} disabled={!writable}
            onClick={advanceAllWaiting}>
            一键推进全部待选图（{data.counts.waiting_input}）
          </Button>
        )}
        {data.counts?.failed > 0 && (
          <Button loading={bulkAdvancing} disabled={!writable} onClick={retryAllFailed}>
            一键重试全部失败（{data.counts.failed}）
          </Button>
        )}
        {adoptableCount > 0 && (
          <Button type="primary" ghost loading={bulkAdopting} disabled={!writable}
            onClick={adoptAllAdoptable}>
            批量采用本页全部结果（{adoptableCount}）
          </Button>
        )}
        {selectedTaskIds.length > 0 && (
          <Button type="primary" loading={bulkAdopting}
            onClick={() => adoptTasks(data.items.filter((x) => selectedTaskIds.includes(x.id)))}>
            采用选中（{selectedTaskIds.length}）
          </Button>
        )}
        {(bulkProgress || bulkAdopting) && (
          <span className="research-muted">
            {bulkAdopting || bulkAdvancing
              ? `处理中 ${bulkProgress?.done || 0}/${bulkProgress?.total || 0}…`
              : `已处理 ${bulkProgress.done}/${bulkProgress.total}` +
                (bulkProgress.failed?.length ? `，失败 ${bulkProgress.failed.length}` : "")}
          </span>
        )}
      </Space>
    )}
    {adoptResult && (
      <Alert
        style={{ marginBottom: 16 }}
        type={adoptResult.failed.length ? "warning" : "success"}
        showIcon
        closable
        onClose={() => setAdoptResult(null)}
        title={`批量采用完成：成功 ${adoptResult.ok} 项` +
          (adoptResult.skipped ? `，跳过 ${adoptResult.skipped} 项（版本不符或非中文）` : "") +
          (adoptResult.failed.length ? `，失败 ${adoptResult.failed.length} 项` : "")}
        description={adoptResult.failed.length ? (
          <div>
            {adoptResult.failed.slice(0, 5).map((f, i) => (
              <div key={i} style={{ fontSize: 12, color: "#a8071a" }}>
                {f.item.source_paper_title || f.item.id}：{f.msg}
              </div>
            ))}
          </div>
        ) : undefined}
      />
    )}
    {loading ? <Spin style={{ display: "block", margin: 50 }} /> : data.items.length ? <div className="research-history">{data.items.map((item) => <div className="research-history-row" key={item.id}>
      <div><strong>{item.source_paper_title || item.title || "正在识别论文"}</strong><small>{TOOL_LABELS[item.tool]}{admin && user?.role === "admin" ? ` · 用户 ${item.owner_id}` : ""}</small>{item.source_paper_id && onPaper && <Button type="link" size="small" onClick={() => onPaper(item.source_paper_id)}>打开论文</Button>}</div>
      <div><Tag color={item.status === "failed" ? "error" : item.status === "waiting_input" ? "warning" : item.status === "succeeded" ? "success" : "processing"}>{taskLabel(item)}</Tag><small>{STAGES[item.stage] || STATUS_LABELS[item.status] || item.stage}</small>{item.queue_position && <small>队列参考序号 {item.queue_position}（按创建时间）</small>}<small>本次执行：{formatElapsed(item)}</small></div>
      <time>{new Date(item.created_at).toLocaleString("zh-CN", { hour12: false })}</time>
      <div className="research-history-actions">
        <Button type="link" onClick={() => onOpen(item.id)}>{item.status === "waiting_input" ? "选图并继续" : isActive(item.status) ? "查看进度" : "查看 / 修改 / 确认"}</Button>
        {writable && ["failed", "canceled"].includes(item.status) && <Button type="link" loading={actingId === item.id} disabled={Boolean(actingId)} onClick={() => taskAction(item, "retry")}>重试</Button>}
        {writable && ["queued", "running", "waiting_input"].includes(item.status) && <Popconfirm title="取消此任务？" description="保留原文和已有结果；不会替换前台旧稿。" onConfirm={() => taskAction(item, "cancel")}><Button type="link" disabled={Boolean(actingId)}>取消</Button></Popconfirm>}
        {writable && <Popconfirm title="删除这条生成记录？" description="将同时删除原文、报告和导出文件，且无法恢复。" okText="删除" cancelText="取消" okButtonProps={{ danger: true }} onConfirm={() => deleteTask(item)}><Button type="link" danger disabled={isActive(item.status) || Boolean(deletingId)} loading={deletingId === item.id}>删除</Button></Popconfirm>}
      </div>
    </div>)}</div> : <Card><Empty description="当前筛选没有任务；上方统计仍显示其他状态的任务数量" /></Card>}
    {data.total > filters.page_size && <Pagination current={filters.page} pageSize={filters.page_size} total={data.total} onChange={(page) => setFilters((old) => ({ ...old, page }))} showSizeChanger={false} style={{ marginTop: 24 }} />}
    <Modal title={selected?.name} open={Boolean(selected)} footer={null} onCancel={() => { if (!creating) setSelected(null); }} closable={!creating} keyboard={!creating} destroyOnHidden width={640} maskClosable={false}>{selected && <ResearchForm key={selected.id} tool={selected} api={api} paperId={paperId} onBusyChange={setCreating} onCreated={(task) => { setSelected(null); onOpen(task.id); }} />}</Modal>
  </div>;
}
