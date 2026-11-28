import { ReloadOutlined } from "@ant-design/icons";
import { Button, Card, Descriptions, Segmented, Select, Space, Tag, Tooltip, Typography } from "antd";
import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { listPapers, listGenTasks, regenerate, submitForReview } from "../api/papers.js";
import DataTable from "../components/DataTable.jsx";
import { useToast } from "../components/Toast.jsx";
import Research from "./Research.jsx";

/**
 * 生成任务日志（AF-FE-08）：状态 / 模型 / 耗时 / 失败原因 / 版本可查，支持单件重跑。
 * 有任务处于 queued/running 时自动轮询（5s），跑完即停，避免长期空转打接口。
 */

const STATUS_TAG = {
  succeeded: ["success", "成功"],
  failed: ["error", "失败"],
  running: ["processing", "执行中"],
  queued: ["default", "排队中"],
  canceled: ["default", "已取消"],
};
const PAPER_STATUS = {
  draft: ["default", "草稿 / 修改中"],
  generating: ["processing", "生成中"],
  pending_review: ["warning", "待审核"],
  published: ["success", "已发布"],
  rejected: ["error", "已拒绝"],
  archived: ["default", "已归档"],
};
const POLL_MS = 5000;

const fmtTime = (v) => (v ? new Date(v).toLocaleString("zh-CN", { hour12: false }) : "—");
const fmtDuration = (ms) => (ms == null ? "—" : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);

export default function Tasks() {
  const [search, setSearch] = useSearchParams();
  const kind = search.get("kind") === "research" ? "research" : "paper";
  return <Space orientation="vertical" size={20} style={{ width: "100%" }}>
    <Segmented aria-label="任务类型" value={kind} options={[{ value: "paper", label: "论文流水线" }, { value: "research", label: "科研工具任务" }]} onChange={(value) => {
      const next = new URLSearchParams(search);
      if (value === "research") next.set("kind", value); else next.delete("kind");
      setSearch(next);
    }} />
    {kind === "research" ? <Research /> : <PaperTasks />}
  </Space>;
}

function PaperTasks() {
  const toast = useToast();
  const [search, setSearch] = useSearchParams();
  const paperId = search.get("paperId") || "";

  const [papers, setPapers] = useState([]);
  const [state, setState] = useState({ loading: true, error: null, items: [], total: 0 });
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(null);

  const current = papers.find((a) => a.paper_id === paperId) || null;

  const loadPapers = useCallback(() => {
    listPapers({ page_size: 100 })
      .then((d) => setPapers(d.items))
      .catch(() => setPapers([]));
  }, []);

  useEffect(loadPapers, [loadPapers]);

  const load = useCallback(() => {
    setState((s) => ({ ...s, loading: s.items.length === 0, error: null }));
    listGenTasks({ paperId: paperId || undefined, page, page_size: 50 })
      .then((d) => setState({ loading: false, error: null, items: d.items, total: d.total }))
      .catch((e) => setState({ loading: false, error: e, items: [], total: 0 }));
  }, [paperId, page]);

  useEffect(load, [load]);

  // 有任务未结束才轮询
  useEffect(() => {
    const active = state.items.some((t) => t.status === "queued" || t.status === "running");
    if (!active) return undefined;
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [state.items, load]);

  function pickPaper(value) {
    setPage(1);
    setSearch(value ? { paperId: value } : {});
  }

  async function rerun(row) {
    setBusy(row.id);
    try {
      const data = await regenerate(row.paper_id, row.task_type);
      toast.success(data.message + (data.unpublished ? "（已发布内容已下架，需重新审核）" : ""));
      load();
      loadPapers();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(null);
    }
  }

  async function submit() {
    setBusy("submit");
    try {
      await submitForReview(paperId);
      toast.success("已提交审核，可在「内容审核」中处理");
      loadPapers();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(null);
    }
  }

  const columns = [
    {
      key: "paper_id",
      title: "文献",
      render: (r) => (
        <>
          <Link to={`/papers/${r.paper_id}`}>{r.paper_title || r.paper_id}</Link>
          <div>
            <Typography.Text type="secondary">{r.paper_id}</Typography.Text>
          </div>
        </>
      ),
    },
    {
      key: "task_label",
      title: "产物",
      render: (r) => (
        <>
          <div>{r.task_label || r.task_type}</div>
          <Typography.Text type="secondary">{r.output_type}</Typography.Text>
        </>
      ),
    },
    {
      key: "status",
      title: "状态",
      width: 100,
      render: (r) => {
        const [color, label] = STATUS_TAG[r.status] || ["default", r.status];
        return <Tag color={color}>{label}</Tag>;
      },
    },
    { key: "model_name", title: "所用模型", render: (r) => r.model_name || "—" },
    { key: "duration_ms", title: "耗时", width: 100, render: (r) => fmtDuration(r.duration_ms) },
    { key: "output_version", title: "版本", width: 80, render: (r) => `v${r.output_version}` },
    {
      key: "finished_at",
      title: "完成时间",
      width: 170,
      render: (r) => fmtTime(r.finished_at || r.created_at),
    },
    {
      key: "error_msg",
      title: "失败原因",
      render: (r) =>
        r.error_msg ? (
          <Tooltip title={r.error_msg}>
            <Typography.Text type="danger" ellipsis style={{ maxWidth: 220 }}>
              {r.error_msg}
            </Typography.Text>
          </Tooltip>
        ) : (
          "—"
        ),
    },
    {
      key: "ops",
      title: "操作",
      width: 110,
      render: (r) => (
        <Button type="link" size="small" loading={busy === r.id} onClick={() => rerun(r)}>
          重新生成
        </Button>
      ),
    },
  ];

  return (
    <Card
      title="生成任务"
      variant="borderless"
      extra={
        paperId && (
          <Space>
            <Link to={`/papers/${paperId}`}>
              <Button>编辑资料包</Button>
            </Link>
            <Button type="primary" loading={busy === "submit"} onClick={submit}>
              提交审核
            </Button>
          </Space>
        )
      }
    >
      <Typography.Paragraph type="secondary">
        7 项 AI 产物各有任务记录，另有 1 个著录抽取任务；状态、模型、耗时和失败原因均可查。失败时可单件重跑；
        核心产物齐全后可提交审核，英文评述为可选项。
      </Typography.Paragraph>

      <Space wrap style={{ marginBottom: 16 }}>
        <Select
          showSearch
          allowClear
          style={{ width: 380 }}
          placeholder="全部文献"
          value={paperId || undefined}
          onChange={(v) => pickPaper(v || "")}
          filterOption={(input, option) => option.label.toLowerCase().includes(input.toLowerCase())}
          options={papers.map((a) => ({
            value: a.paper_id,
            label: `${a.title}（${a.paper_id}）`,
          }))}
        />
        <Button icon={<ReloadOutlined />} onClick={load}>
          刷新
        </Button>
      </Space>

      {current && (
        <Descriptions
          size="small"
          bordered
          column={{ xs: 1, sm: 2, md: 4 }}
          style={{ marginBottom: 16 }}
          items={[
            {
              key: "status",
              label: "当前状态",
              children: (
                <Tag color={(PAPER_STATUS[current.status] || ["default"])[0]}>
                  {(PAPER_STATUS[current.status] || [null, current.status])[1]}
                </Tag>
              ),
            },
            { key: "files", label: "已生成产物", children: `${current.file_count} / 8` },
            {
              key: "redline",
              label: "红线校验",
              children:
                current.redline_status === "blocked" ? (
                  <Tag color="warning">红线提醒</Tag>
                ) : current.redline_status === "passed" ? (
                  <Tag color="success">通过</Tag>
                ) : (
                  <Tag>未校验</Tag>
                ),
            },
            { key: "version", label: "资料包版本", children: `v${current.version}` },
          ]}
        />
      )}

      <DataTable
        columns={columns}
        rows={state.items}
        loading={state.loading}
        error={state.error}
        onRetry={load}
        empty={paperId ? "该论文暂无生成任务" : "暂无生成任务，先在「上传与导入」创建资料包"}
        page={page}
        pageSize={50}
        total={state.total}
        onPageChange={setPage}
      />
    </Card>
  );
}
