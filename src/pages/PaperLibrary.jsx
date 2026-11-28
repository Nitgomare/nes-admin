import { EditOutlined, FileZipOutlined, PlusOutlined, ReloadOutlined } from "@ant-design/icons";
import {
  Alert, Button, Card, Checkbox, Dropdown, Input, Modal, Progress, Select, Space, Tag, Tooltip, Typography,
} from "antd";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { deletePaper, listPapers } from "../api/papers.js";
import { can, useAuth } from "../app/AuthContext.jsx";
import DataTable from "../components/DataTable.jsx";
import { useDialog, useToast } from "../components/Toast.jsx";
import { researchApi } from "../api/research.js";
import { taskLabel } from "../../shared/research/queueView.js";
import { readListMemory, saveListMemory } from "../../shared/listMemory.js";
import { useListScroll } from "../../shared/useListScroll.js";

/**
 * 论文库：资料包总览（全状态），也是**建包的唯一入口**（Plan 12 F1）。
 *
 * 创建方式只有两条，按「从哪儿开始」划分而不是按文件类型划分：
 * - **ZIP 导入** —— 从上传文档开始，一次性导入并分析；
 * - **从编辑开始** —— 从基本信息开始录入，文档之后逐件单独导入。
 *
 * 两条路径的终点是同一个（编辑器的「基本信息」页签），接下来的操作序列完全一样：
 * 补基本信息 → 补著录 → 补文档 → 送审。原先并列的「上传 PDF 走流水线」不再是创建方式，
 * 它变成编辑器「文档与文件」里的「上传 ① 原文 PDF」+「AI 生成」两个动作。
 *
 * 建包的唯一入口在这里，**销包的唯一入口**也在这里：整包删除（含对象存储里的全部文件）
 * 不可撤销，因此只给 admin，且已发布的要在弹窗里再确认一次。
 */

const STATUS = [
  { value: "", label: "全部状态" },
  { value: "draft", label: "草稿 / 修改中" },
  { value: "generating", label: "生成中" },
  { value: "pending_review", label: "待审核" },
  { value: "published", label: "已发布" },
  { value: "rejected", label: "已拒绝" },
  { value: "archived", label: "已归档" },
];
const STATUS_COLOR = {
  draft: "default",
  generating: "processing",
  pending_review: "warning",
  published: "success",
  rejected: "error",
  archived: "default",
};
const STATUS_LABEL = Object.fromEntries(STATUS.filter((s) => s.value).map((s) => [s.value, s.label]));

export default function PaperLibrary() {
  const navigate = useNavigate();
  const toast = useToast();
  const dialog = useDialog();
  const { user } = useAuth();
  // 删除连文件一起抹且不可撤销，与素材库删除同级：只给 admin
  const removable = can(user, "paper_produce", "manage");
  const memoryKey = `nes.admin.paper-library.${user?.id}`;
  const initial = useRef(readListMemory(sessionStorage, memoryKey, { page: 1, q: "", status: "" }));
  const requestVersion = useRef(0);
  const [page, setPage] = useState(initial.current.page);
  const [q, setQ] = useState(initial.current.q);
  const [keyword, setKeyword] = useState(initial.current.q);
  const [status, setStatus] = useState(initial.current.status);
  const [generation, setGeneration] = useState(null);
  const [selectedTools, setSelectedTools] = useState(["review"]);
  const [submitting, setSubmitting] = useState(false);
  const [generationError, setGenerationError] = useState("");
  // 批量生成：勾选多篇后一次性入队，避免逐篇点「重生成」
  const [batchKeys, setBatchKeys] = useState([]);
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchResult, setBatchResult] = useState(null);
  const researchWritable = can(user, "research_tools", "write") && can(user, "paper_produce", "write");
  const [state, setState] = useState({ loading: true, error: null, items: [], total: 0 });
  useListScroll(`${memoryKey}.scroll`, !state.loading);
  useEffect(() => { saveListMemory(sessionStorage, memoryKey, { page, q, status }); }, [memoryKey, page, q, status]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (keyword.trim() !== q) { setPage(1); setQ(keyword.trim()); }
    }, 250);
    return () => clearTimeout(timer);
  }, [keyword, q]);

  const load = useCallback((quiet = false) => {
    const version = ++requestVersion.current;
    if (!quiet) setState((s) => ({ ...s, loading: true, error: null }));
    listPapers({ page, page_size: 20, q: q || undefined, status: status || undefined })
      .then((d) => { if (version === requestVersion.current) setState({ loading: false, error: null, items: d.items, total: d.total }); })
      .catch((e) => { if (version === requestVersion.current && !quiet) setState((s) => ({ ...s, loading: false, error: e })); });
  }, [page, q, status]);

  useEffect(() => { load(); return () => { requestVersion.current += 1; }; }, [load]);
  useEffect(() => { const timer = setInterval(() => load(true), 5000); return () => clearInterval(timer); }, [load]);

  /**
   * 批量生成：把勾选论文的评述 / 技术追踪一次性入队。
   *
   * 后端限制「最多同时排队 3 个」，所以这里不能一口气全投——
   * 超出容量的会返回「最多同时排队」错误，我们把它记为「待补投」而不是失败，
   * 让用户知道剩余部分会在队列腾空后继续，而不是被静默丢弃。
   */
  async function startBatchGeneration() {
    setBatchRunning(true);
    setBatchResult(null);
    const ok = [];
    const queuedFull = [];
    const failed = [];

    for (const paperId of batchKeys) {
      for (const tool of selectedTools) {
        try {
          const form = new FormData();
          form.append("paper_id", paperId);
          form.append("tool", tool);
          form.append("options", JSON.stringify({ language: "zh", depth: "standard", confirm_plan: tool === "review" }));
          const task = await researchApi.create(form, crypto.getRandomValues(new Uint32Array(4)).join("-"));
          if (task.status === "failed") throw new Error(task.error_message || "队列暂不可用");
          ok.push({ paperId, tool });
        } catch (error) {
          const msg = error.message || "";
          if (msg.includes("最多同时排队")) queuedFull.push({ paperId, tool });
          else failed.push({ paperId, tool, msg });
        }
      }
    }

    setBatchRunning(false);
    setBatchResult({ ok, queuedFull, failed });
    load(true);
    if (ok.length && !queuedFull.length && !failed.length) {
      toast.success(`已入队 ${ok.length} 项任务`);
      setBatchKeys([]);
    }
  }

  async function startGeneration() {
    setSubmitting(true); setGenerationError("");
    const failed = [], succeeded = [];
    for (const tool of selectedTools) {
      try {
        const form = new FormData();
        form.append("paper_id", generation.paper_id); form.append("tool", tool);
        form.append("options", JSON.stringify({ language: "zh", depth: "standard", confirm_plan: tool === "review" }));
        const task = await researchApi.create(form, crypto.getRandomValues(new Uint32Array(4)).join("-"));
        if (task.status === "failed") throw new Error(task.error_message || "队列暂不可用，请在任务页重试");
        succeeded.push(tool);
      } catch (error) { failed.push(`${tool === "review" ? "文章评述" : "技术追踪"}：${error.message}`); }
    }
    load(true); setSubmitting(false);
    if (succeeded.length) toast.success(`${succeeded.length} 项任务已加入队列或已有同类任务，旧稿继续保留`);
    if (failed.length) { setGenerationError(failed.join("；")); setSelectedTools(selectedTools.filter((tool) => !succeeded.includes(tool))); }
    else setGeneration(null);
  }

  /**
   * 删除确认。已发布的论文多一句「前台立即不可见」并直接带上 `force` ——
   * 后端对已发布件要求显式确认，与其让用户点两次弹窗，不如在这一次里就把后果说清楚。
   */
  function confirmDelete(row) {
    const published = row.status === "published";
    dialog.confirm({
      title: `删除论文《${row.title}》？`,
      content: (
        <>
          <div>
            将永久删除该资料包的全部内容：8 件套文档、正文插图、著录与指标、引文与图表记录，
            对象存储里的文件一并抹除。<strong>此操作不可撤销。</strong>
          </div>
          {published && (
            <div style={{ marginTop: 8 }}>
              该论文<strong>已发布</strong>，删除后前台列表与详情页立即不可见。
            </div>
          )}
        </>
      ),
      okText: published ? "仍然删除" : "删除",
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          const result = await deletePaper(row.paper_id, published);
          toast.success(`已删除，清理了 ${result.objects_purged} 个资料包文件`);
        } catch (e) {
          toast.error(e.message); // 仍有生成任务在跑之类的 409 要让人看见
          throw e; // 抛回去让弹窗留在原地，用户不必重新找这一行
        }
        // 删掉本页最后一条时退回上一页，否则会停在一张空表上（改页码会经 load 自动重取）
        if (state.items.length === 1 && page > 1) setPage(page - 1);
        else load();
      },
    });
  }

  const columns = [
    {
      key: "title",
      title: "文献",
      render: (r) => (
        <>
          <Link to={`/papers/${r.paper_id}`}>{r.title}</Link>
          <div>
            <Typography.Text type="secondary">{r.paper_id}</Typography.Text>
          </div>
        </>
      ),
    },
    {
      key: "meta",
      title: "机构 / 类型 / 标签",
      // DDL v2：机构是主机构、标签是多值（都来自关联表）
      render: (r) => {
        const chips = [r.agency, r.type, ...(r.tags || [])].filter(Boolean);
        return chips.length ? (
          <Space size={4} wrap>
            {chips.map((v) => (
              <Tag key={v}>{v}</Tag>
            ))}
          </Space>
        ) : (
          "—"
        );
      },
    },
    {
      key: "status",
      title: "状态",
      width: 120,
      render: (r) => <Tag color={STATUS_COLOR[r.status]}>{STATUS_LABEL[r.status] || r.status}</Tag>,
    },
    {
      key: "file_count",
      title: "文档",
      width: 130,
      render: (r) => (
        <Space size={6}>
          <Progress
            percent={Math.round((r.file_count / 8) * 100)}
            size="small"
            showInfo={false}
            style={{ width: 60 }}
          />
          <Typography.Text type="secondary">{r.file_count}/8</Typography.Text>
        </Space>
      ),
    },
    {
      key: "ai_tasks",
      title: "AI 生成状态",
      width: 215,
      render: (r) => <Space orientation="vertical" size={2}>{[["review", "评述"], ["tech", "技术追踪"]].map(([tool, label]) => {
        const task = r.ai_tasks?.[tool];
        return <Button key={tool} type="link" size="small" disabled={!task || !can(user, "research_tools", "view") || (user?.role !== "admin" && task.owner_id !== user?.id)} onClick={() => navigate(`/research/${task.id}`)}>
          {label}：{taskLabel(task ? { ...task, tool } : null)}
        </Button>;
      })}</Space>,
    },
    {
      key: "biblio_gaps",
      title: "著录",
      width: 150,
      // 著录不全的论文在前台会缺元数据表、拼不出引用格式，列表里直接点出来待补哪几项
      render: (r) =>
        r.biblio_gaps?.length ? (
          <Tooltip title={`待补：${r.biblio_gaps.join("、")}`}>
            <Tag color="warning">缺 {r.biblio_gaps.length} 项</Tag>
          </Tooltip>
        ) : (
          <Tag color="success">完整</Tag>
        ),
    },
    {
      key: "rank_no",
      title: "榜位 / 热度",
      width: 130,
      render: (r) =>
        r.rank_no || r.heat_score !== null ? (
          <Space size={4}>
            {r.rank_no && <Tag color="blue">#{r.rank_no}</Tag>}
            {r.heat_score !== null && r.heat_score !== undefined && <Tag>{r.heat_score}</Tag>}
          </Space>
        ) : (
          <Typography.Text type="secondary">未录指标</Typography.Text>
        ),
    },
    {
      key: "redline_status",
      title: "红线",
      width: 100,
      render: (r) =>
        r.redline_status === "blocked" ? (
          <Tag color="warning">提醒</Tag>
        ) : r.redline_status === "passed" ? (
          <Tag color="success">通过</Tag>
        ) : (
          <Tag>未校验</Tag>
        ),
    },
    { key: "version", title: "版本", width: 80, render: (r) => `v${r.version}` },
    {
      key: "updated_at",
      title: "更新时间",
      width: 170,
      render: (r) => (r.updated_at ? new Date(r.updated_at).toLocaleString("zh-CN", { hour12: false }) : "—"),
    },
    {
      key: "ops",
      title: "操作",
      width: removable ? 200 : 150,
      fixed: "right",
      render: (r) => (
        <Space size={4}>
          {researchWritable && <Button type="link" size="small" disabled={!r.files?.includes("source_pdf")} onClick={() => { setGeneration(r); setSelectedTools(["review"]); setGenerationError(""); }}>重生成</Button>}
          <Button type="link" size="small" onClick={() => navigate(`/papers/${r.paper_id}`)}>
            编辑
          </Button>
          <Button type="link" size="small" onClick={() => navigate(`/research?paperId=${r.paper_id}`)}>
            任务
          </Button>
          {removable && (
            <Button type="link" size="small" danger onClick={() => confirmDelete(r)}>
              删除
            </Button>
          )}
        </Space>
      ),
    },
  ];

  return (
    <><Card
      title="论文库"
      variant="borderless"
      extra={
        <Dropdown
          trigger={["click"]}
          menu={{
            onClick: ({ key }) => navigate(key),
            items: [
              {
                key: "/papers/new/zip",
                icon: <FileZipOutlined />,
                label: (
                  <div style={{ maxWidth: 300, whiteSpace: "normal" }}>
                    <div>ZIP 导入（一次性导入并分析）</div>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      从上传文档开始：一次识别 PDF / Markdown / HTML 与图片目录，确认映射后落库
                    </Typography.Text>
                  </div>
                ),
              },
              {
                key: "/papers/new",
                icon: <EditOutlined />,
                label: (
                  <div style={{ maxWidth: 300, whiteSpace: "normal" }}>
                    <div>从编辑开始（手工建包）</div>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      从基本信息开始录入，先建出空资料包；8 件套之后逐件单独导入
                    </Typography.Text>
                  </div>
                ),
              },
            ],
          }}
        >
          <Button type="primary" icon={<PlusOutlined />}>
            新建论文
          </Button>
        </Dropdown>
      }
    >
      <Typography.Paragraph type="secondary">
        资料包总览（全状态）。点开任一论文可维护基本信息 / 著录 / 文档与文件；人工修订与流水线产出同源同版本，
        改动后需重新提交审核。
      </Typography.Paragraph>

      <Space wrap style={{ marginBottom: 16 }}>
        <Input.Search
          allowClear
          placeholder="搜索标题或编号"
          style={{ width: 260 }}
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
        />
        <Select
          style={{ width: 160 }}
          value={status}
          onChange={(v) => {
            setPage(1);
            setStatus(v);
          }}
          options={STATUS}
        />
        <Button icon={<ReloadOutlined />} onClick={() => load()}>
          刷新
        </Button>
        <Button onClick={() => navigate("/research?status=running")}>生成中 / 任务队列</Button>
        <Button onClick={() => navigate("/research?tool=review&status=waiting_input")}>待选图</Button>
      </Space>

      {researchWritable && batchKeys.length > 0 && (
        <div
          style={{
            display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap",
            padding: "10px 14px", marginBottom: 12,
            background: "#eef5ff", border: "1px solid #b9d6ff", borderRadius: 8,
          }}
        >
          <span style={{ fontWeight: 600 }}>已选 {batchKeys.length} 篇</span>
          <Checkbox.Group
            options={[
              { value: "review", label: "文章评述" },
              { value: "tech", label: "技术追踪" },
            ]}
            value={selectedTools}
            onChange={setSelectedTools}
            disabled={batchRunning}
          />
          <Button
            type="primary"
            loading={batchRunning}
            disabled={!selectedTools.length}
            onClick={startBatchGeneration}
          >
            批量生成（{batchKeys.length * selectedTools.length} 项）
          </Button>
          <Button onClick={() => { setBatchKeys([]); setBatchResult(null); }} disabled={batchRunning}>
            取消选择
          </Button>
        </div>
      )}

      {batchResult && (
        <Alert
          style={{ marginBottom: 12 }}
          type={batchResult.failed.length ? "warning" : batchResult.queuedFull.length ? "info" : "success"}
          showIcon
          closable
          onClose={() => setBatchResult(null)}
          title={
            `批量入队完成：成功 ${batchResult.ok.length} 项` +
            (batchResult.queuedFull.length ? `，排队已满 ${batchResult.queuedFull.length} 项` : "") +
            (batchResult.failed.length ? `，失败 ${batchResult.failed.length} 项` : "")
          }
          description={
            <>
              {batchResult.queuedFull.length > 0 && (
                <div>
                  这些任务因「最多同时排队 3 个」未能入队，等队列腾空后重新点击即可：
                  <div style={{ marginTop: 4, fontSize: 12, color: "#8a6d3b" }}>
                    {batchResult.queuedFull.map((x) => x.paperId).join("、")}
                  </div>
                </div>
              )}
              {batchResult.failed.length > 0 && (
                <div style={{ marginTop: 6 }}>
                  失败原因：
                  {batchResult.failed.map((x, i) => (
                    <div key={i} style={{ fontSize: 12, color: "#a8071a" }}>{x.paperId}：{x.msg}</div>
                  ))}
                </div>
              )}
            </>
          }
        />
      )}

      <DataTable
        columns={columns}
        rows={state.items}
        rowKey={(r) => r.paper_id}
        loading={state.loading}
        error={state.error}
        onRetry={load}
        empty="暂无论文，点右上角「新建论文」创建资料包"
        page={page}
        pageSize={20}
        total={state.total}
        onPageChange={setPage}
        selectedKeys={batchKeys}
        onSelectionChange={(keys) => setBatchKeys(keys)}
        rowSelectable={(r) => Boolean(r.files?.includes("source_pdf"))}
      />
    </Card>
    <Modal title={`重生成 · ${generation?.title || ""}`} open={Boolean(generation)} confirmLoading={submitting}
      okText="加入生成队列" okButtonProps={{ disabled: !selectedTools.length }} onOk={startGeneration}
      closable={!submitting} cancelButtonProps={{ disabled: submitting }} maskClosable={false} onCancel={() => setGeneration(null)}>
      <Alert type="info" showIcon title="保留前台旧稿；评述生成方案后会等待你选图，不占运行名额。完成后请预览、修改并确认采用。" style={{ marginBottom: 20 }} />
      <Checkbox.Group options={[{ value: "review", label: "文章评述（需选图）" }, { value: "tech", label: "技术追踪" }]} value={selectedTools} disabled={submitting} onChange={setSelectedTools} />
      {generationError && <Alert type="error" title={generationError} style={{ marginTop: 16 }} />}
    </Modal></>
  );
}
