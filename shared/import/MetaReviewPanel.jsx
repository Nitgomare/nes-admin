import { ReloadOutlined, RobotOutlined } from "@ant-design/icons";
import { Alert, Button, Collapse, Empty, Radio, Space, Tag, Typography } from "antd";
import FieldWithEvidence from "./FieldWithEvidence.jsx";

/**
 * 「论文信息（AI 识别）」面板（Plan 13 · AX-FE-02）。
 *
 * 挂在 ZIP 导入向导第二步、产物映射表**之上**：编辑先看字段对不对，再看文件映射对不对，
 * 顺序与他的关注度一致（字段错了要改十几处，映射错了只改一个下拉）。
 *
 * **按后端下发的 `groups` 渲染，不硬编码字段列表** —— `extract/specs.py` 加一行字段，
 * 这个面板自动多一行，无需前端改动（Plan 13 · AC9）。所以这里没有任何字段名常量，
 * 除了一个例外：`agency`（主机构）不是 AI 抽的字段，而是从识别出的机构里**人工单选**
 * 指定的 —— 模型分不清哪家是通信作者单位，猜错会让左栏机构分面与热榜整体偏斜。
 */

/** 从识别结果生成初始表单值：`suggest_only` 的不自动填（要点「采纳」）。 */
export function initialMetaValues(meta) {
  const values = {};
  Object.entries(meta?.values || {}).forEach(([key, envelope]) => {
    if (envelope?.suggest_only) return;
    if (envelope?.value === null || envelope?.value === undefined) return;
    values[key] = envelope.value;
  });
  return values;
}

/** 识别出的机构名（供主机构单选）。 */
function orgOptions(values) {
  const list = Array.isArray(values.affiliations) ? values.affiliations : [];
  return list.map((o) => (typeof o === "string" ? o : o?.text)).filter(Boolean);
}

export default function MetaReviewPanel({ meta, values, onChange, onRetry, busy, disabled }) {
  if (!meta) return null;

  const stats = meta.stats || {};
  const groups = meta.groups || [];
  const set = (key, value) => onChange({ ...values, [key]: value });
  const orgs = orgOptions(values);
  const hasRequiredStats =
    stats.required_hit != null && stats.required_total != null;
  const requiredComplete =
    hasRequiredStats && stats.required_hit === stats.required_total;
  const ranking = values.journal_name === meta.journal_ranking?.journal_name
    ? meta.journal_ranking
    : null;

  const header = (
    <Space wrap>
      <RobotOutlined />
      <Typography.Text strong>论文信息（AI 识别）</Typography.Text>
      {hasRequiredStats ? (
        <Tag color={requiredComplete ? "green" : "red"}>
          {`必填 ${stats.required_hit}/${stats.required_total}`}
        </Tag>
      ) : (
        stats.hit != null && <Tag color="blue">{`命中 ${stats.hit}/${stats.total}`}</Tag>
      )}
      {stats.hit != null && (
        <Typography.Text type="secondary">{`已识别 ${stats.hit} 项`}</Typography.Text>
      )}
      {stats.elapsed_ms != null && (
        <Typography.Text type="secondary">{`${Math.round(stats.elapsed_ms / 1000)}s`}</Typography.Text>
      )}
      {stats.model && <Tag>{stats.model}</Tag>}
    </Space>
  );

  const extra = (
    <Space size={4} onClick={(e) => e.stopPropagation()}>
      {onRetry && (
        <Button size="small" icon={<ReloadOutlined />} loading={busy} onClick={onRetry}>
          重新识别
        </Button>
      )}
      <Button size="small" disabled={disabled || !Object.keys(values).length} onClick={() => onChange({})}>
        全部弃用
      </Button>
    </Space>
  );

  return (
    <Collapse
      defaultActiveKey={["meta"]}
      items={[
        {
          key: "meta",
          label: header,
          extra,
          children: (
            <Space orientation="vertical" size={10} style={{ width: "100%" }}>
              {meta.degraded && (
                <Alert
                  type="warning"
                  showIcon
                  title={meta.degraded}
                  description="导入不受影响：字段可以现在手动填，也可以建包后在「基本信息」与「著录信息」两个页签补。"
                />
              )}

              {!meta.degraded && !groups.length && (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有识别到任何字段" />
              )}

              {groups.map((group) => (
                <div key={group.key}>
                  <Typography.Text strong style={{ fontSize: 13 }}>
                    {group.label}
                  </Typography.Text>
                  <div style={{ marginTop: 4 }}>
                    {group.fields.map((spec) => (
                      <FieldWithEvidence
                        key={spec.key}
                        spec={spec}
                        envelope={meta.values?.[spec.key]}
                        value={values[spec.key]}
                        disabled={disabled}
                        onChange={(v) => set(spec.key, v)}
                      />
                    ))}
                  </div>
                </div>
              ))}

              {ranking && (
                <Alert
                  type="info"
                  showIcon
                  title={ranking.jcr_quartile
                    ? `期刊分区：JCR ${ranking.jcr_quartile} · ${ranking.sci_zone}（${ranking.year}）`
                    : `期刊分区：SJR ${ranking.quartile}（SCImago ${ranking.year}）`}
                  description={ranking.jcr_quartile ? (
                    <Space>
                      <a href={ranking.jcr_url} target="_blank" rel="noopener noreferrer">JCR 来源</a>
                      <a href={ranking.cas_url} target="_blank" rel="noopener noreferrer">中科院分区来源</a>
                    </Space>
                  ) : (
                    <a href={ranking.url} target="_blank" rel="noopener noreferrer">查看 {ranking.journal_name} 的数据来源</a>
                  )}
                />
              )}

              {orgs.length > 0 && (
                <div>
                  <Typography.Text strong style={{ fontSize: 13 }}>
                    主机构
                  </Typography.Text>
                  <Typography.Text type="secondary" style={{ marginLeft: 8, fontSize: 12 }}>
                    AI 不猜这一项：它决定左栏机构分面与机构热榜的归属，猜错会让分面整体偏斜
                  </Typography.Text>
                  <div style={{ marginTop: 4 }}>
                    <Radio.Group
                      disabled={disabled}
                      value={values.agency}
                      onChange={(e) => set("agency", e.target.value)}
                      options={orgs.map((name) => ({ value: name, label: name }))}
                    />
                    {values.agency && (
                      <Button type="link" size="small" onClick={() => set("agency", undefined)}>
                        清除
                      </Button>
                    )}
                  </div>
                </div>
              )}

              {meta.truncated?.length > 0 && (
                <Alert
                  type="info"
                  showIcon
                  title={`${meta.truncated.join("、")} 只送入了开头部分`}
                  description="超长文档按预算截断，模型没有看到全文 —— 靠后的字段（如基金项目）可能因此漏识别。"
                />
              )}

              {meta.notes?.length > 0 && (
                <Alert
                  type="info"
                  showIcon
                  title={`${meta.notes.length} 条识别说明`}
                  description={meta.notes.map((n, i) => (
                    <div key={i}>{n}</div>
                  ))}
                />
              )}

              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                以上字段会随「确认导入」一起写入；留空的可在建包后的「基本信息」「著录信息」页签补。
                AI 识别刊名后按已核实来源匹配 JCR 和中科院分区；未收录时查询公开 SJR。分区和影响因子不由模型猜测。
              </Typography.Text>
            </Space>
          ),
        },
      ]}
    />
  );
}
