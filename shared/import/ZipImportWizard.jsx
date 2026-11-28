import { InboxOutlined } from "@ant-design/icons";
import {
  Alert, Button, Checkbox, Descriptions, Empty, Progress, Result, Select,
  Space, Steps, Table, Tag, Typography, Upload as AntUpload,
} from "antd";
import { useEffect, useState } from "react";
import MetaReviewPanel, { initialMetaValues } from "./MetaReviewPanel.jsx";

/**
 * 资料包 ZIP 导入向导（Plan 09 · §5 / ZP-FE-01）。
 *
 * 0820 反馈的原诉求：**一次上传替代五次切 tab**。实测建包时压缩包不能一次性识别并
 * 映射 PDF / Markdown / HTML 与图片目录，仍要人工逐项切标签页导入。
 *
 * 三步、两阶段：
 *
 *     ① 上传文档 ──▶ ② 识别结果确认 ──▶ ③ 导入完成
 *                        └ 预检只读不写，用户能在落库前看到「哪个文件被认成哪一件产物、
 *                          哪张图对不上」，再决定导不导。这是反馈明确要的「字段预览和导入确认」。
 *
 * `paperId` 有值 = 向已有资料包追加（D4，反馈实测的正是这个场景）；留空 = 新建论文。
 *
 * Plan 13 在第二步加了一块「论文信息（AI 识别）」：预检时后端已把包内文档交给 DeepSeek
 * 抽过一遍题录字段，这里把结果渲染成可编辑表单，核对后随 `commit` 一起落库。识别失败、
 * 关闭、或包里没有文本产物时 `report.meta` 为空/降级，**导入链路完全不受影响**。
 *
 * Plan 12 改两处：
 * - **第一步不再要元数据**。需求原话是「ZIP 导入从上传文档开始」；标题取包内顶层目录名
 *   （后端 `_suggest_title`），期刊 / 机构 / 类型 / 关键词统一在导入后的「基本信息」与
 *   「著录信息」两个页签补 —— 同一批字段不在两个地方问；
 * - 完成页的「去编辑」落在 `?tab=basic`，且走 `navigate` 而非 `href`（不整页刷新）。
 */

const IGNORE = "ignore";

export default function ZipImportWizard({ paperId, onDone, compact = false, api, toast = { success() {}, error() {} }, onEdit, personal = false, onBusyChange }) {
  const { inspectZip, commitZip, extractZipMeta } = api;
  const [step, setStep] = useState(0);
  const [file, setFile] = useState(null);
  const [progress, setProgress] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [report, setReport] = useState(null);
  const [mappings, setMappings] = useState({});
  const [ignoreUnresolved, setIgnoreUnresolved] = useState(false);
  // AI 识别出的字段中，用户核对后**要落库的那一份**（`suggest_only` 的默认不在里面）
  const [metaValues, setMetaValues] = useState({});
  const [extracting, setExtracting] = useState(false);
  const [result, setResult] = useState(null);

  useEffect(() => { onBusyChange?.(busy || extracting); }, [busy, extracting, onBusyChange]);

  function reset() {
    setStep(0);
    setFile(null);
    setReport(null);
    setMappings({});
    setIgnoreUnresolved(false);
    setMetaValues({});
    setResult(null);
    setError(null);
    setProgress(null);
  }

  async function inspect() {
    if (!file) return setError("请先选择资料包 ZIP");
    setBusy(true);
    setError(null);
    setProgress(0);
    try {
      const data = await inspectZip(file, paperId, setProgress);
      setReport(data);
      // 用户没动过的成员沿用自动识别；未识别的先落 ignore，逼用户显式指派
      setMappings(
        Object.fromEntries([
          ...data.files.map((f) => [f.member, f.matched ? f.file_type : IGNORE]),
          ...data.unmatched.map((f) => [f.member, IGNORE]),
        ])
      );
      setIgnoreUnresolved(false);
      setMetaValues(initialMetaValues(data.meta));
      setStep(1);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
      setProgress(null);
    }
    return undefined;
  }

  async function commit() {
    setBusy(true);
    setError(null);
    try {
      // 不带任何元数据：标题由后端取包内顶层目录名，其余字段在「基本信息」页签补
      const data = await commitZip(
        {
          ticket: report.ticket,
          mappings,
          ...(personal ? { version: report.version, authorization: report.authorization } : {}),
          ignore_unresolved: ignoreUnresolved,
          // 空对象不发：后端据此区分"没识别"与"识别了但全被弃用"
          meta: Object.keys(metaValues).length ? metaValues : undefined,
        },
        paperId
      );
      setResult(data);
      setStep(2);
      toast.success(data.message);
      onDone?.(data);
    } catch (e) {
      // ticket 过期 / 被用掉了就得从头来，留在第二步只会让用户反复点确认
      setError(e.message);
      if (/过期|重新上传/.test(e.message || "")) setStep(0);
    } finally {
      setBusy(false);
    }
  }

  async function reExtract() {
    setExtracting(true);
    setError(null);
    try {
      const meta = await extractZipMeta(report.ticket, mappings, paperId, report);
      setReport((r) => ({ ...r, meta }));
      setMetaValues(initialMetaValues(meta));
      if (meta.degraded) toast.error(meta.degraded);
      else if (meta.stats?.required_total != null) {
        toast.success(
          `已重新识别：必填 ${meta.stats.required_hit ?? 0}/${meta.stats.required_total}`
        );
      } else {
        toast.success(`已重新识别：命中 ${meta.stats?.hit ?? 0} 项`);
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setExtracting(false);
    }
  }

  const assigned = Object.values(mappings).filter((v) => v && v !== IGNORE);
  const duplicated = assigned.length !== new Set(assigned).size;
  const unresolved = report?.unresolved || [];

  return (
    <Space orientation="vertical" size={16} style={{ width: "100%" }}>
      <Steps
        size="small"
        current={step}
        items={[
          { title: "上传文档" },
          { title: "识别结果确认" },
          { title: "导入完成" },
        ]}
      />

      {error && <Alert type="error" showIcon title={error} closable onClose={() => setError(null)} />}

      {step === 0 && (
        <>
          <AntUpload.Dragger
            accept=".zip,application/zip"
            maxCount={1}
            beforeUpload={(f) => {
              setFile(f);
              setError(null);
              return false; // 交给「开始识别」统一提交，不走 antd 自动上传
            }}
            onRemove={() => setFile(null)}
            fileList={file ? [{ uid: "1", name: file.name }] : []}
          >
            <p className="ant-upload-drag-icon">
              <InboxOutlined />
            </p>
            <p className="ant-upload-text">点击或拖拽资料包 ZIP 到此处</p>
            <p className="ant-upload-hint">
              一次识别 PDF / Markdown / HTML 与图片目录，并由 AI 从文档里读出标题、期刊、
              作者、关键词等字段。上传后先出识别报告，确认无误再落库；≤ 200MB、≤ 500 个成员。
            </p>
          </AntUpload.Dragger>

          {progress !== null && (
            <>
              <Progress percent={progress} />
              {/* 传完之后还要等字段识别（同步调模型，最长 AI_META_TIMEOUT 秒）。
                  不给这句话，进度条会停在 100% 不动，用户只能猜是不是卡死了 */}
              {progress === 100 && (
                <Typography.Text type="secondary">
                  上传完成，正在识别产物、解析图片引用并抽取论文字段，最长约 90 秒…
                </Typography.Text>
              )}
            </>
          )}

          {!paperId && (
            <Alert
              type="info"
              showIcon
              title="字段不在这一步填"
              description="下一步会给出 AI 从文档里读到的标题、期刊、作者、关键词等字段供你核对；识别未开启或失败时它们留空，标题取包内顶层目录名。任何时候都可以在建包后的「基本信息」与「著录信息」两个页签补齐。"
            />
          )}

          <Space wrap>
            <Button type="primary" loading={busy} disabled={!file} onClick={inspect}>
              开始识别
            </Button>
            {file && (
              <Typography.Text type="secondary">
                {`已选择：${file.name} · ${(file.size / 1024 / 1024).toFixed(1)} MB`}
              </Typography.Text>
            )}
          </Space>
        </>
      )}

      {step === 1 && report && (
        <>
          <Descriptions
            size="small"
            column={{ xs: 1, sm: 2, md: 4 }}
            items={[
              { key: "n", label: "包名", children: report.zip_name },
              { key: "m", label: "成员", children: `${report.member_count} 个` },
              { key: "i", label: "图片", children: `${report.images.length} 张` },
              {
                key: "t",
                label: "目标",
                children: personal ? <Tag color="blue">个人投稿草稿</Tag> : paperId ? <Tag color="blue">追加到 {paperId}</Tag> : <Tag>新建资料包</Tag>,
              },
            ]}
          />

          <MetaReviewPanel
            meta={report.meta}
            values={metaValues}
            onChange={setMetaValues}
            onRetry={reExtract}
            busy={extracting}
            disabled={busy}
          />

          <div>
            <Typography.Text strong>产物映射</Typography.Text>
            <Typography.Text type="secondary" style={{ marginLeft: 8 }}>
              自动识别不准时在这里改；同一件产物只能指派一个文件
            </Typography.Text>
            <Table
              size="small"
              rowKey="member"
              pagination={false}
              style={{ marginTop: 8 }}
              dataSource={[...report.files, ...report.unmatched]}
              columns={[
                {
                  title: "包内文件",
                  dataIndex: "member",
                  ellipsis: true,
                  render: (v, row) => (
                    <Space size={6}>
                      {row.matched ? <Tag color="green">✓</Tag> : <Tag color="warning">⚠</Tag>}
                      <Typography.Text style={{ fontSize: 12 }}>{v}</Typography.Text>
                    </Space>
                  ),
                },
                {
                  title: "大小",
                  dataIndex: "size",
                  width: 90,
                  render: (v) => `${Math.max(1, Math.round(v / 1024))} KB`,
                },
                {
                  title: "导入为",
                  width: 200,
                  render: (_, row) => (
                    <Select
                      size="small"
                      style={{ width: "100%" }}
                      value={mappings[row.member] || IGNORE}
                      onChange={(v) => setMappings((m) => ({ ...m, [row.member]: v }))}
                      options={[
                        { value: IGNORE, label: "忽略（不导入）" },
                        ...report.assignable.map((a) => ({ value: a.value, label: a.label })),
                      ]}
                    />
                  ),
                },
                {
                  title: "说明",
                  dataIndex: "reason",
                  ellipsis: true,
                  render: (v, row) =>
                    v || (row.rewritten ? `将重写 ${row.rewritten} 处图片引用` : ""),
                },
              ]}
            />
          </div>

          <div>
            <Typography.Text strong>{`图片 ${report.images.length} 张`}</Typography.Text>
            <Typography.Text type="secondary" style={{ marginLeft: 8 }}>
              落盘名统一归一化为小写，正文引用会同步改写 —— 这是大小写不一致导致破图的根治办法
            </Typography.Text>
            {report.images.length === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="包内没有图片" />
            ) : (
              <Table
                size="small"
                rowKey="member"
                pagination={report.images.length > 10 ? { pageSize: 10 } : false}
                style={{ marginTop: 8 }}
                dataSource={report.images}
                columns={[
                  { title: "包内文件", dataIndex: "member", ellipsis: true },
                  { title: "落盘为", dataIndex: "target", width: 220 },
                  {
                    title: "正文引用",
                    dataIndex: "ref_count",
                    width: 150,
                    render: (v, row) =>
                      v > 0 ? (
                        <Tag color="green">{`引用 ${v} 次`}</Tag>
                      ) : (
                        <Tag color="warning" title={row.warning}>
                          未被引用
                        </Tag>
                      ),
                  },
                ]}
              />
            )}
          </div>

          {report.warnings.length > 0 && (
            <Alert
              type="warning"
              showIcon
              title={`${report.warnings.length} 条提醒`}
              description={report.warnings.map((w, n) => (
                <div key={n}>{w}</div>
              ))}
            />
          )}

          {unresolved.length > 0 && (
            <Alert
              type="error"
              showIcon
              title={`${unresolved.length} 处图片引用无法解析`}
              description={
                <>
                  <div style={{ marginBottom: 8 }}>
                    这些位置在导入后会是破图。可以先取消、把图补进 ZIP 再来一次；
                    也可以先导入、之后在编辑器里用「图片资产」补图。
                  </div>
                  {unresolved.slice(0, 8).map((u, n) => (
                    <div key={n} style={{ fontFamily: "monospace", fontSize: 12 }}>
                      {`${u.member}:${u.line}   ${u.ref}`}
                    </div>
                  ))}
                  {unresolved.length > 8 && <div>…另有 {unresolved.length - 8} 处</div>}
                  <Checkbox
                    style={{ marginTop: 10 }}
                    checked={ignoreUnresolved}
                    onChange={(e) => setIgnoreUnresolved(e.target.checked)}
                  >
                    {personal ? "确认缺图仍然导入，并将缺图说明一并提交审核" : "仍然导入（正文将有破图，该论文红线状态会置为未校验）"}
                  </Checkbox>
                </>
              }
            />
          )}

          {duplicated && (
            <Alert type="error" showIcon title="同一件产物被指派了多个文件，请只保留一个" />
          )}
          {assigned.length === 0 && report.images.length === 0 && (
            <Alert type="warning" showIcon title="当前映射下没有任何内容会被导入" />
          )}

          <Space>
            <Button onClick={reset}>取消</Button>
            <Button
              type="primary"
              loading={busy}
              disabled={
                duplicated ||
                (unresolved.length > 0 && !ignoreUnresolved) ||
                (assigned.length === 0 && report.images.length === 0)
              }
              onClick={commit}
            >
              确认导入
            </Button>
          </Space>
        </>
      )}

      {step === 2 && result && (
        <Result
          status="success"
          title={personal ? "综述资料包已导入个人草稿" : result.created ? `资料包 ${result.paper_id} 已创建` : `已导入到 ${result.paper_id}`}
          subTitle={result.message}
          extra={[
            <Button key="again" onClick={reset}>
              再导一个
            </Button>,
            // compact = 在编辑器的补件弹窗里，本来就已经在这篇论文上，不需要「去编辑」
            !compact && (
              <Button
                key="edit"
                type="primary"
                onClick={() => onEdit?.(result)}
              >
                {personal ? "继续编辑投稿" : "去编辑（基本信息）"}
              </Button>
            ),
          ].filter(Boolean)}
        >
          <Descriptions
            size="small"
            column={{ xs: 1, sm: 2 }}
            items={[
              { key: "f", label: "导入产物", children: result.files.join("、") || "—" },
              { key: "i", label: "图片", children: `${result.images} 张` },
              { key: "r", label: "重写引用", children: `${result.rewrite_count} 处` },
              {
                key: "o",
                label: "未被引用的图",
                children: result.refs?.orphans?.length
                  ? result.refs.orphans.join("、")
                  : "无",
              },
            ]}
          />
          {result.unresolved?.length > 0 && (
            <Alert
              type="warning"
              showIcon
              style={{ marginTop: 12 }}
              title={`正文仍有 ${result.unresolved.length} 处缺图${personal ? "，已记录你的确认，审核时会同时显示" : "，请在编辑器的「图片资产」里补图后再提交审核"}`}
            />
          )}
        </Result>
      )}
    </Space>
  );
}
