import {
  DownloadOutlined, EditOutlined, FileZipOutlined, PictureOutlined, SyncOutlined,
  ThunderboltOutlined, UploadOutlined,
} from "@ant-design/icons";
import {
  Alert, Button, Progress, Space, Tag, Tooltip, Typography, Upload,
} from "antd";
import { useState } from "react";
import { downloadDocument, generateAll, uploadContent, uploadSourcePdf } from "../../api/papers.js";
import DataTable from "../DataTable.jsx";
import { useDialog, useToast } from "../Toast.jsx";
import { PAPER_TOOLS } from "../../../shared/research/paperTools.js";
import { STATUS_LABELS, isActive } from "../../../shared/research/model.js";

/**
 * 文档与文件（Plan 12 F6）—— 原「产物编辑」的清单视图。
 *
 * 这里把 8 项产物一次摆出来：
 * 有没有、什么版本、多大、什么时候更新的，然后才是点进单件编辑。
 *
 * 三个 ① 特有的行为，都与后端语义对齐、不给必然报错的按钮：
 * - **不给「编辑」** —— `produce._assert_editable` 对 `source_pdf` 一律 422，原始件必须保留；
 * - **给「上传 / 替换」** —— 这是 Plan 12 补的缺口：过去原文只能在建包那一次落进来，
 *   ZIP 里没带 PDF 的包事后补不进原文，`regenerate()` 的前置检查于是永远不过；
 * - 替换原文**不升论文版本、不作废红线**，只在清单里给一条时间差提醒（见 `staleNote`）。
 */

const FMT_TAG = { pdf: "PDF", markdown: "MD", html: "HTML" };

const fmtSize = (n) =>
  n == null ? "—" : n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
const fmtTime = (v) =>
  v ? new Date(v).toLocaleString("zh-CN", { hour12: false, month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";

/**
 * 原文比译稿新时提醒重生成。
 *
 * **只提醒、不阻断**：校对时换一版排版更清晰的同篇 PDF 是常见操作，硬拦会误伤；
 * 但换成另一版原文而忘记重出译稿，前台就会出现译文与原文对不上的内容。
 */
function staleNote(docs) {
  const pdf = docs.find((d) => d.file_type === "source_pdf");
  if (!pdf?.exists || !pdf.updated_at) return null;
  const pdfAt = new Date(pdf.updated_at).getTime();
  const older = docs.filter(
    (d) => d.file_type !== "source_pdf" && d.exists && d.updated_at &&
      new Date(d.updated_at).getTime() < pdfAt
  );
  if (!older.length) return null;
  return `① 原文 PDF 更新于 ${fmtTime(pdf.updated_at)}，晚于 ${older
    .map((d) => `${"①②③④⑤⑥⑦⑧"[d.seq - 1]} ${d.label}`)
    .join("、")}。若这次换的是不同版本的原文，建议点「重生成」或「AI 生成」重出这几件。`;
}

export default function DocumentList({
  paperId,
  documents,
  writable,
  onEdit,
  onChanged,
  onOpenZip,
  onOpenAssets,
  onRegenerate,
  researchTasks = {},
  researchEnabled = true,
  onOpenResearchTask,
}) {
  const toast = useToast();
  const dialog = useDialog();
  const [busy, setBusy] = useState(null);
  const [progress, setProgress] = useState(null);

  const docs = documents || [];
  const hasPdf = docs.some((d) => d.file_type === "source_pdf" && d.exists);
  const hasReview = docs.some((d) => d.file_type === "review_md" && d.exists);
  const ready = docs.filter((d) => d.exists).length;
  const missingCore = docs.filter((d) => d.core && !d.exists);
  const stale = staleNote(docs);

  async function importDoc(doc, file) {
    setBusy(doc.file_type);
    setProgress(0);
    try {
      const result = await uploadContent(paperId, doc.file_type, file, setProgress);
      toast.success(result.message);
      onChanged?.();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(null);
      setProgress(null);
    }
    return false; // 阻止 antd 自动上传
  }

  async function importPdf(file) {
    setBusy("source_pdf");
    setProgress(0);
    try {
      const result = await uploadSourcePdf(paperId, file, setProgress);
      toast.success(result.message);
      onChanged?.();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(null);
      setProgress(null);
    }
    return false;
  }

  async function download(doc) {
    setBusy(`dl:${doc.file_type}`);
    try {
      await downloadDocument(paperId, doc.file_type, doc.file_name);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(null);
    }
  }

  function generate() {
    dialog.confirm({
      title: "用 AI 生成 7 项产物？",
      content:
        "将派发 7 个产物生成任务和 1 个著录抽取任务，并把论文状态置为「生成中」；结果会覆盖已有的 ②③④⑤⑥⑦⑧。" +
        "已手工校对过的内容请先下载备份。",
      okText: "开始生成",
      cancelText: "取消",
      onOk: async () => {
        setBusy("generate");
        try {
          const result = await generateAll(paperId);
          toast.success(result.message + (result.unpublished ? "（已发布内容已下架，需重新审核）" : ""));
          onChanged?.();
        } catch (e) {
          toast.error(e.message);
        } finally {
          setBusy(null);
        }
      },
    });
  }

  const columns = [
    {
      key: "seq",
      title: "#",
      width: 46,
      render: (r) => <Typography.Text type="secondary">{"①②③④⑤⑥⑦⑧"[r.seq - 1]}</Typography.Text>,
    },
    {
      key: "label",
      title: "文档",
      render: (r) => (
        <>
          <Space size={6} wrap>
            <span>{r.label}</span>
            {r.core && !r.exists && <Tag color="error">送审必需</Tag>}
          </Space>
          <div>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {r.file_type === "source_pdf"
                ? "原始件，全部产物的溯源基准 —— 不提供在线编辑"
                : r.file_type === "zh_html"
                  ? "由 ③ 中文译稿渲染，改 ③ 保存后会自动重渲染"
                  : r.exists
                    ? r.file_name
                    : "尚未生成，可直接人工撰写或导入文件"}
            </Typography.Text>
          </div>
        </>
      ),
    },
    { key: "format", title: "格式", width: 76, render: (r) => <Tag>{FMT_TAG[r.format] || r.format}</Tag> },
    {
      key: "status",
      title: "状态",
      width: 150,
      render: (r) =>
        !r.exists ? (
          <Tag color="warning">{r.file_type === "source_pdf" ? "未上传" : "未生成"}</Tag>
        ) : r.file_type === "source_pdf" ? (
          <Tag color="success">{`已上传 ${fmtSize(r.size_bytes)}`}</Tag>
        ) : (
          <Space size={4}>
            <Tag color="success">{`v${r.version}`}</Tag>
            {r.file_type === "zh_html" && <Tag>自动</Tag>}
          </Space>
        ),
    },
    { key: "updated_at", title: "更新时间", width: 120, render: (r) => <Typography.Text type="secondary" style={{ fontSize: 12 }}>{fmtTime(r.updated_at)}</Typography.Text> },
    {
      key: "ops",
      title: "操作",
      width: 268,
      render: (r) => (
        <Space size={2} wrap>
          {/* ① 没有「编辑」：后端对原始件一律 422，给了按钮就是给一个必然失败的入口 */}
          {r.editable && (
            <Button type="link" size="small" icon={<EditOutlined />} onClick={() => onEdit?.(r.file_type)}>
              编辑
            </Button>
          )}
          {writable && r.file_type === "source_pdf" && (
            <Upload accept=".pdf,application/pdf" maxCount={1} showUploadList={false} beforeUpload={importPdf}>
              <Button
                type={r.exists ? "link" : "primary"}
                size="small"
                icon={<UploadOutlined />}
                loading={busy === "source_pdf"}
              >
                {r.exists ? "替换" : "上传"}
              </Button>
            </Upload>
          )}
          {writable && r.editable && (
            <Upload
              accept={r.format === "html" ? ".html,.htm" : ".md,.markdown,.txt"}
              maxCount={1}
              showUploadList={false}
              beforeUpload={(file) => importDoc(r, file)}
            >
              <Button type="link" size="small" loading={busy === r.file_type}>
                导入文件
              </Button>
            </Upload>
          )}
          <Button
            type="link"
            size="small"
            icon={<DownloadOutlined />}
            disabled={!r.exists}
            loading={busy === `dl:${r.file_type}`}
            onClick={() => download(r)}
          >
            下载
          </Button>
          {writable && r.task_type && (
            <Tooltip title={PAPER_TOOLS[r.task_type]
              ? (!researchEnabled ? "没有 AI 科研工具操作权限" : hasPdf ? "使用 AI 科研工具，预览确认后才替换当前文档" : "需先上传 ① 英文原文 PDF")
              : r.task_type === "review_en"
              ? (hasReview ? "单件重跑，不影响其他产物" : "需先生成或导入 ⑤ 中文文章评述")
              : (hasPdf ? "单件重跑，不影响其他产物" : "需先上传 ① 英文原文 PDF")}>
              <Button
                type="link"
                size="small"
                icon={<SyncOutlined />}
                disabled={(r.task_type === "review_en" ? !hasReview : !hasPdf)
                  || (Boolean(PAPER_TOOLS[r.task_type]) && (!researchEnabled || isActive(researchTasks[r.task_type]?.status)))}
                onClick={() => onRegenerate?.(r.task_type, r.label)}
              >
                {PAPER_TOOLS[r.task_type] ? r.exists ? "重新生成" : "AI 生成" : "重生成"}
              </Button>
            </Tooltip>
          )}
          {PAPER_TOOLS[r.task_type] && researchTasks[r.task_type] && <Button type="link" size="small"
            onClick={() => onOpenResearchTask?.(r.task_type, researchTasks[r.task_type].id)}>
            {STATUS_LABELS[researchTasks[r.task_type].status] || "查看记录"} · {researchTasks[r.task_type].status === "waiting_input" ? "确认方案" : "查看进度 / 预览"}
          </Button>}
        </Space>
      ),
    },
  ];

  return (
    <>
      <div
        style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          gap: 12, flexWrap: "wrap", marginBottom: 12,
        }}
      >
        <Space size={8} wrap>
          {writable && (
            <Button icon={<FileZipOutlined />} onClick={onOpenZip}>
              导入 ZIP 补件
            </Button>
          )}
          {writable && (
            <Tooltip title={hasPdf
              ? "派发 7 个产物生成任务和 1 个著录抽取任务，结果会覆盖 ②③④⑤⑥⑦⑧"
              : "需先上传 ① 英文原文 PDF"}>
              <Button
                icon={<ThunderboltOutlined />}
                disabled={!hasPdf}
                loading={busy === "generate"}
                onClick={generate}
              >
                AI 生成产物
              </Button>
            </Tooltip>
          )}
          <Button icon={<PictureOutlined />} onClick={onOpenAssets}>
            图片资产
          </Button>
        </Space>
        <Typography.Text type="secondary">
          {`${hasPdf ? "原文 PDF 在位" : "原文 PDF 未上传"} · ${ready}/8 件`}
          {missingCore.length ? ` · 缺 ${missingCore.map((d) => d.label).join("、")}` : ""}
        </Typography.Text>
      </div>

      {progress !== null && <Progress percent={progress} style={{ marginBottom: 12 }} />}

      {!hasPdf && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          title="「AI 生成」需要先上传 ① 英文原文 PDF"
          description="流水线以原文为唯一输入。也可以完全不用 AI —— 每一行的「导入文件」都能把已经写好的稿子直接导进来。"
        />
      )}

      <DataTable columns={columns} rows={docs} rowKey={(r) => r.file_type} />

      {stale && <Alert type="warning" showIcon style={{ marginTop: 14 }} title={stale} />}

      <Alert
        type="info"
        showIcon
        style={{ marginTop: 10 }}
        title="「导入文件」与在线编辑同一套语义"
        description={
          <>
            <div>
              覆盖该件正文 → 版本 +1 → 旧红线结论作废并重新入队校验 → 已发布内容立即下架回草稿，需重新提交审核。
            </div>
            <div>
              ① 原文 PDF 的「上传 / 替换」<strong>不升版本、不改状态、不作废红线</strong> —— 它是溯源基准，不参与正文渲染。
            </div>
            <div>
              送审要求 ② 英文清洗版、③ 中文译稿、⑤ 中文文章评述；④⑥⑦⑧ 为可选产物，英文评述缺失不影响送审。
            </div>
          </>
        }
      />
    </>
  );
}
