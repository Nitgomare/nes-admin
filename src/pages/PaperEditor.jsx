import { ArrowLeftOutlined, FileZipOutlined } from "@ant-design/icons";
import { Alert, Button, Card, Drawer, Modal, Space, Tabs, Tag, Typography } from "antd";
import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { getPaper, grantAssets, regenerate, submitForReview } from "../api/papers.js";
import BasicInfoForm from "../components/paper/BasicInfoForm.jsx";
import BiblioForm from "../components/paper/BiblioForm.jsx";
import DocumentEditor from "../components/paper/DocumentEditor.jsx";
import DocumentList from "../components/paper/DocumentList.jsx";
import FiguresPanel from "../components/paper/FiguresPanel.jsx";
import ReviewCreditsForm from "../components/paper/ReviewCreditsForm.jsx";
import ContributorsForm from "../components/paper/ContributorsForm.jsx";
import ResearchAttachments from "../components/paper/ResearchAttachments.jsx";
import PaperResearchDialog from "../components/paper/PaperResearchDialog.jsx";
import { researchApi } from "../api/research.js";
import { PAPER_TOOLS, latestPaperTasks } from "../../shared/research/paperTools.js";
import { isActive } from "../../shared/research/model.js";
import MetricsForm from "../components/paper/MetricsForm.jsx";
import RefsTable from "../components/paper/RefsTable.jsx";
import AssetRail from "../components/editor/AssetRail.jsx";
import ZipImportWizard from "../components/import/ZipImportWizard.jsx";
import ErrorRetry from "../components/state/ErrorRetry.jsx";
import Loading from "../components/state/Loading.jsx";
import { useDialog, useToast } from "../components/Toast.jsx";
import { useAuth, can } from "../app/AuthContext.jsx";

/**
 * 论文工作台（Plan 12 F5）。
 *
 * **页签顺序即填写顺序**，第一个恒为「基本信息」：
 *
 *     基本信息 ▸ 著录信息 ▸ 文档与文件 ▸ 指标与榜位 ▸ 参考文献 ▸ 引证文献 ▸ 图表
 *
 * 依据是送审门禁的检查顺序（`submit()` 先查核心产物齐备、再查著录必填）—— 编辑照着
 * 从左到右填一遍，最后一定能过门禁。过去第一个页签是「产物编辑」，打开一篇新建的空包
 * 第一眼是六个空白编辑器，而它最该做的事是先把标题和著录补上。
 *
 * 语义上仍是两条**刻意不同**的写入路径，界面上也分开：
 * - **改产物**（「文档与文件」里的单件编辑 / 导入）：保存即版本 +1、红线结论作废重校、
 *   已发布内容下架回草稿（PRD §13.1）；
 * - **改基本信息 / 著录 / 指标 / 引文 / 图表**：不改状态、不升版本 —— 补一条 DOI 或
 *   刷一次下载量不该把已发布文章推下线。
 *
 * `?tab=` 只为刷新/分享不丢位置；**默认值恒为 `basic`**，不做「记住上次页签」——
 * 否则「从基本信息开始」这条规则第二次进来就失效了。
 */

const TABS = ["basic", "biblio", "documents", "review", "contributors", "metrics", "refs", "cited", "figures"];
const DEFAULT_TAB = "basic";

const STATUS_TAG = {
  draft: ["default", "草稿 / 修改中"],
  generating: ["processing", "生成中"],
  pending_review: ["warning", "待审核"],
  published: ["success", "已发布"],
  rejected: ["error", "已拒绝"],
  archived: ["default", "已归档"],
};

export default function PaperEditor() {
  const { paperId } = useParams();
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const toast = useToast();
  const dialog = useDialog();
  const { user } = useAuth();
  const writable = can(user, "paper_produce", "write");
  const researchWritable = writable && can(user, "research_tools", "write");
  const researchVisible = can(user, "research_tools", "view");

  const [paper, setPaper] = useState({ loading: true, error: null, data: null });
  const [editingDoc, setEditingDoc] = useState(null); // 文档与文件的二级视图：正在编辑哪一件
  const [docDirty, setDocDirty] = useState(false);     // 由 DocumentEditor 提上来
  const [zipOpen, setZipOpen] = useState(false);
  const [railOpen, setRailOpen] = useState(false);
  const [assetsKey, setAssetsKey] = useState(0);       // 变化即让 AssetRail 重取
  const [researchSelection, setResearchSelection] = useState(null);
  const [researchTasks, setResearchTasks] = useState([]);
  const [researchError, setResearchError] = useState("");
  const loadResearch = useCallback((signal) => {
    if (!researchVisible) return;
    return researchApi.list({ paper_id: paperId, page_size: 100 }, signal).then((data) => {
      if (!signal?.aborted) { setResearchTasks(data.items); setResearchError(""); }
    }).catch((error) => { if (!signal?.aborted) setResearchError(error.message); });
  }, [paperId, researchVisible]);
  useEffect(() => {
    setResearchTasks([]);
    setResearchSelection(null);
    const controller = new AbortController();
    loadResearch(controller.signal);
    return () => controller.abort();
  }, [loadResearch]);
  const researchActive = researchTasks.some((task) => isActive(task.status));
  useEffect(() => {
    if (!researchActive) return;
    const controller = new AbortController();
    const timer = setInterval(() => loadResearch(controller.signal), 5000);
    return () => { clearInterval(timer); controller.abort(); };
  }, [loadResearch, researchActive]);

  const requested = search.get("tab");
  const section = TABS.includes(requested) ? requested : DEFAULT_TAB;

  const loadPaper = useCallback(() => {
    setPaper((s) => ({ ...s, loading: true, error: null }));
    getPaper(paperId)
      .then((data) => setPaper({ loading: false, error: null, data }))
      .catch((error) => setPaper({ loading: false, error, data: null }));
  }, [paperId]);

  useEffect(loadPaper, [loadPaper]);

  // 未发布论文的插图要凭 Cookie 才读得到（浏览器发 <img> 时带不了 Bearer 头）。
  // 进页面先换一张，预览区与资产缩略图才不会是满屏破图；换不到也不阻断编辑。
  useEffect(() => {
    grantAssets(paperId).catch(() => {});
  }, [paperId]);

  // 关标签 / 刷新前拦截未保存的正文
  useEffect(() => {
    if (!docDirty) return undefined;
    const onLeave = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [docDirty]);

  /** 切页签写回 URL（replace：翻页签不该塞满前进后退历史） */
  const gotoTab = useCallback(
    (next) => {
      setSearch(next === DEFAULT_TAB ? {} : { tab: next }, { replace: true });
    },
    [setSearch]
  );

  /** 有未保存正文时统一走这道确认（切顶层页签、返回文件清单两处共用） */
  const guard = useCallback(
    (run) => {
      if (!docDirty) return run();
      return dialog.confirm({
        title: "当前有未保存的修改",
        content: "离开会丢失这些修改，确定继续？",
        okText: "放弃修改并离开",
        okButtonProps: { danger: true },
        cancelText: "留在当前",
        onOk: run,
      });
    },
    [docDirty, dialog]
  );

  function switchTab(next) {
    if (next === section) return;
    guard(() => {
      setDocDirty(false);
      // 离开「文档与文件」就退回清单视图：下次进来先看齐备度，而不是上次那件的正文
      if (next !== "documents") setEditingDoc(null);
      gotoTab(next);
    });
  }

  async function submit() {
    const run = async () => {
      try {
        await submitForReview(paperId);
        toast.success("已提交审核，可在「内容审核」中处理");
        loadPaper();
      } catch (e) {
        toast.error(e.message);
      }
    };
    if (!docDirty) return run();
    return dialog.confirm({
      title: "当前有未保存的修改",
      content: "提交审核不会包含这些修改，确定继续？",
      okText: "仍然提交",
      cancelText: "返回保存",
      onOk: run,
    });
  }

  async function rerun(taskType, label) {
    if (PAPER_TOOLS[taskType]) {
      if (!researchWritable) return toast.error("没有 AI 科研工具操作权限");
      return guard(() => setResearchSelection({ tool: taskType, taskId: null }));
    }
    dialog.confirm({
      title: `重新生成「${label}」？`,
      content: "只重跑这一件，不影响其他产物；已发布内容会下架回生成中，需重新提交审核。",
      okText: "重新生成",
      cancelText: "取消",
      onOk: async () => {
        try {
          const result = await regenerate(paperId, taskType);
          toast.success(result.message + (result.unpublished ? "（已发布内容已下架）" : ""));
          loadPaper();
        } catch (e) {
          toast.error(e.message);
        }
      },
    });
  }

  if (paper.loading) return <Loading />;
  if (paper.error) return <ErrorRetry error={paper.error} onRetry={loadPaper} />;

  const a = paper.data;
  const [statusColor, statusLabel] = STATUS_TAG[a.status] || ["default", a.status];
  const readyDocs = (a.documents || []).filter((d) => d.exists).length;

  // 「文档与文件」的两级视图：清单（默认）↔ 单件正文编辑。
  // `key={editingDoc}` 让切件时整体重建 —— 复用同一个 CodeMirror 实例会把上一件的
  // 撤销历史串到下一件里。
  const docsPane = editingDoc ? (
    <DocumentEditor
      key={editingDoc}
      paperId={paperId}
      fileType={editingDoc}
      writable={writable}
      assetsKey={assetsKey}
      onBack={() =>
        guard(() => {
          setDocDirty(false);
          setEditingDoc(null);
          loadPaper(); // 回清单要看到刚保存的版本号与时间
        })
      }
      onDirtyChange={setDocDirty}
      onSaved={loadPaper}
      onAssetsChanged={() => setAssetsKey((k) => k + 1)}
    />
  ) : (
    <DocumentList
      paperId={paperId}
      documents={a.documents}
      writable={writable}
      onEdit={setEditingDoc}
      onChanged={loadPaper}
      onOpenZip={() => setZipOpen(true)}
      onOpenAssets={() => setRailOpen(true)}
      onRegenerate={rerun}
      researchTasks={latestPaperTasks(researchTasks, paperId)}
      researchEnabled={researchWritable}
      onOpenResearchTask={(tool, taskId) => guard(() => setResearchSelection({ tool, taskId }))}
    />
  );

  return (
    <Space orientation="vertical" size={16} style={{ width: "100%" }}>
      {researchError && <Alert type="warning" showIcon title={`AI 生成记录暂不可用：${researchError}`}
        action={<Button onClick={() => loadResearch()}>重试</Button>} />}
      <PaperResearchDialog selection={researchSelection} paperId={paperId} paperVersion={a.version} user={user} writable={researchWritable}
        onSelect={setResearchSelection} onClose={() => { setResearchSelection(null); loadResearch(); }}
        onCreated={(task) => setResearchTasks((items) => [task, ...items.filter((item) => item.id !== task.id)])}
        onAdopted={(result) => {
          setResearchSelection(null); setAssetsKey((key) => key + 1);
          toast.success(result.message); loadPaper(); loadResearch();
          grantAssets(paperId).catch(() => {});
        }} />
      <Card
        variant="borderless"
        title={
          <Space wrap>
            <Typography.Text strong>{a.title}</Typography.Text>
            <Tag>{a.paperId}</Tag>
            <Tag color={statusColor}>{statusLabel}</Tag>
            <Tag>资料包 v{a.version}</Tag>
            {a.redline_status === "blocked" && <Tag color="warning">红线提醒</Tag>}
            {a.redline_status === "unchecked" && <Tag color="warning">红线未校验</Tag>}
            {a.redline_status === "passed" && <Tag color="success">红线通过</Tag>}
          </Space>
        }
        extra={
          <Space wrap>
            <Button icon={<ArrowLeftOutlined />} onClick={() => navigate("/papers")}>
              论文库
            </Button>
            <Button onClick={() => navigate(`/tasks?paperId=${a.paperId}`)}>生成任务</Button>
            <Button onClick={() => navigate(`/research?paperId=${encodeURIComponent(a.paperId)}`)}>AI 科研工具</Button>
            {writable && (
              <Button type="primary" onClick={submit}>
                提交审核
              </Button>
            )}
          </Space>
        }
      >
        <Typography.Text type="secondary">
          {[a.agency, a.biblio?.journal?.name, a.type, ...(a.biblio?.keywords || [])]
            .filter(Boolean)
            .join(" · ") || "元数据待补充"}
        </Typography.Text>
      </Card>

      <Card variant="borderless" styles={{ body: { paddingTop: 8 } }}>
        <Tabs
          activeKey={section}
          onChange={switchTab}
          items={[
            {
              key: "basic",
              label: "基本信息",
              children: (
                <BasicInfoForm
                  paperId={a.paperId}
                  paper={a}
                  writable={writable}
                  onSaved={loadPaper}
                />
              ),
            },
            {
              key: "biblio",
              label: "著录信息",
              children: (
                <BiblioForm
                  paperId={a.paperId}
                  biblio={a.biblio}
                  agency={a.agency}
                  completeness={a.completeness}
                  writable={writable}
                  onSaved={(detail) => setPaper({ loading: false, error: null, data: detail })}
                />
              ),
            },
            {
              key: "documents",
              label: `文档与文件 ${readyDocs}/8`,
              children: docsPane,
            },
            {
              key: "research",
              label: "科研附件",
              children: <ResearchAttachments paperId={a.paperId} />,
            },
            {
              key: "review",
              label: "文章评述",
              children: (
                <ReviewCreditsForm
                  paperId={a.paperId}
                  credits={a.reviewCredits}
                  writable={writable}
                  onDirtyChange={setDocDirty}
                  onSaved={loadPaper}
                  onEditReview={() => guard(() => {
                    setDocDirty(false);
                    setEditingDoc("review_md");
                    gotoTab("documents");
                  })}
                />
              ),
            },
            {
              key: "contributors",
              label: "贡献者",
              // Unmount after confirmed departure so discarded drafts cannot
              // survive in AntD's cached pane with their dirty flag cleared.
              children: section === "contributors" ? <ContributorsForm paperId={a.paperId} writable={writable} onDirtyChange={setDocDirty} /> : null,
            },
            {
              key: "metrics",
              label: "指标与榜位",
              children: (
                <MetricsForm paperId={a.paperId} writable={writable} onSaved={loadPaper} />
              ),
            },
            {
              key: "refs",
              label: `参考文献${a.refCounts?.reference ? ` (${a.refCounts.reference})` : ""}`,
              children: (
                <RefsTable
                  paperId={a.paperId}
                  kind="reference"
                  writable={writable}
                  onChanged={loadPaper}
                />
              ),
            },
            {
              key: "cited",
              label: `引证文献${a.refCounts?.citing ? ` (${a.refCounts.citing})` : ""}`,
              children: (
                <RefsTable
                  paperId={a.paperId}
                  kind="citing"
                  writable={writable}
                  onChanged={loadPaper}
                />
              ),
            },
            {
              key: "figures",
              label: `图表${a.figureCount ? ` (${a.figureCount})` : ""}`,
              children: (
                <FiguresPanel paperId={a.paperId} writable={writable} onChanged={loadPaper} />
              ),
            },
          ]}
        />
      </Card>

      <Drawer
        title="图片资产"
        open={railOpen}
        width={380}
        onClose={() => setRailOpen(false)}
        styles={{ body: { padding: 12 } }}
      >
        <AssetRail
          paperId={a.paperId}
          writable={writable}
          refreshKey={assetsKey}
          onCopyPath={(asset) => toast.info(asset.path)}
        />
      </Drawer>

      <Modal
        title={`向资料包 ${a.paperId} 导入 ZIP`}
        open={zipOpen}
        width={900}
        footer={null}
        destroyOnHidden
        onCancel={() => setZipOpen(false)}
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          title="整包补件：一次识别 PDF / Markdown / HTML 与图片目录，同名产物会被覆盖并版本 +1"
          description="导入后旧红线结论作废并重新入队校验；图片按落盘名归一化，正文引用会同步改写。追加到已有资料包时不需要填元数据 —— 编号与基本信息已经有了。"
        />
        <ZipImportWizard
          paperId={a.paperId}
          compact
          onDone={() => {
            loadPaper();
            setAssetsKey((k) => k + 1);
          }}
        />
      </Modal>
    </Space>
  );
}
