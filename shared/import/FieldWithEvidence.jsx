import { CheckOutlined, FileSearchOutlined } from "@ant-design/icons";
import { Button, Input, InputNumber, Popover, Select, Switch, Tag, Typography } from "antd";

/**
 * 一个 AI 识别字段（Plan 13 · AX-FE-01）。
 *
 * 三件事让编辑能在**十秒内**判断一个值可不可信，而不是回头去翻原文：
 *
 * 1. **依据气泡** —— 悬停显示 `file + locator + quote`，即"这个刊名是从哪读出来的"。
 *    这是禁虚构红线在界面上的落点：值可以错，但来源必须能核；
 * 2. **黄标（建议）** —— 置信度低或不在受控值域内的值**不自动填**，要点一下「采纳」才进表单。
 *    默认填进去再让人挑错，等于把审校成本转嫁给下游；
 * 3. **冲突并排** —— 追加导入时若字段已有值，显示「现值 / AI 值」，默认保留现值。
 *
 * 组件本身**不认识任何具体字段**：控件形态由后端下发的 `spec.kind` / `value_set` 决定，
 * 所以 `specs.py` 加一行字段这里不用改（Plan 13 · AC9）。
 */

// 摘要类字段用多行输入 —— 单行框里放一段 800 字的摘要是没法核对的
const LONG_TEXT = new Set(["summary", "abstract_en", "funding"]);
const NUMBER_FIELDS = new Set(["pub_year", "pub_month"]);
const WRAPPING_TAG_STYLE = {
  maxWidth: "100%",
  height: "auto",
  whiteSpace: "normal",
  overflowWrap: "anywhere",
};

/** struct 项 → 一句话展示串。键名由后端 `item_fields` 给，这里只做拼接。 */
function itemLabel(item) {
  if (item == null) return "";
  if (typeof item === "string") return item;
  const main = item.name || item.text || item.title || "";
  const sub = item.name_en || item.nameEn || item.sup || "";
  return sub ? `${main}（${sub}）` : main;
}

function EvidenceBubble({ envelope }) {
  const { evidence, source, alternatives = [] } = envelope || {};
  if (!evidence) return null;
  return (
    <Popover
      title="识别依据"
      content={
        <div style={{ maxWidth: 420 }}>
          <div style={{ marginBottom: 6 }}>
            <Tag>{evidence.file}</Tag>
            <Typography.Text type="secondary">{evidence.locator}</Typography.Text>
            {source && (
              <Tag
                color={source === "rules" ? "cyan" : source === "regex" ? "geekblue" : "purple"}
                style={{ marginLeft: 6 }}
              >
                {source === "rules" ? "规则" : source === "regex" ? "正则" : source === "llm" ? "模型" : source}
              </Tag>
            )}
          </div>
          <Typography.Paragraph
            style={{ fontFamily: "monospace", fontSize: 12, marginBottom: alternatives.length ? 8 : 0 }}
          >
            {evidence.quote}
          </Typography.Paragraph>
          {alternatives.length > 0 && (
            <div style={{ borderTop: "1px solid #f0f0f0", paddingTop: 6 }}>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                其它来源给的值（未采用）：
              </Typography.Text>
              {alternatives.map((alt, i) => (
                <div key={i} style={{ fontSize: 12 }}>
                  {`${alt.source}: ${String(alt.value).slice(0, 60)}`}
                </div>
              ))}
            </div>
          )}
        </div>
      }
    >
      <Button type="text" size="small" icon={<FileSearchOutlined />}>
        依据
      </Button>
    </Popover>
  );
}

export default function FieldWithEvidence({ spec, envelope, value, onChange, disabled }) {
  const { key, label, kind, required = false, value_set: valueSet } = spec;
  const suggestOnly = Boolean(envelope?.suggest_only);
  const conflict = envelope?.conflict;
  const adopted = value !== undefined && value !== null && value !== "";
  const confidence = envelope?.confidence ?? 0;
  const recognized =
    (envelope?.value !== null && envelope?.value !== undefined && envelope?.value !== "") ||
    adopted;

  function control() {
    if (kind === "bool") {
      return (
        <Switch
          size="small"
          disabled={disabled}
          checked={Boolean(value)}
          onChange={(checked) => onChange(checked)}
        />
      );
    }
    if (kind === "struct" || kind === "list") {
      const items = Array.isArray(value) ? value : [];
      if (!items.length) {
        return <Typography.Text type="secondary">未识别</Typography.Text>;
      }
      // 只允许删错项，不在这里新增/改写：整表编辑在「著录信息」页签，
      // 同一批字段不做两套编辑器（Plan 12 的口径）
      return (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 4,
            width: "100%",
            maxWidth: "100%",
            minWidth: 0,
          }}
        >
          {items.map((item, i) => (
            <Tag
              key={i}
              style={WRAPPING_TAG_STYLE}
              closable={!disabled}
              onClose={() => onChange(items.filter((_, n) => n !== i))}
            >
              {itemLabel(item)}
            </Tag>
          ))}
        </div>
      );
    }
    if (valueSet?.length) {
      return (
        <Select
          size="small"
          allowClear
          showSearch
          disabled={disabled}
          style={{ width: 180 }}
          placeholder="未识别"
          value={value || undefined}
          onChange={(v) => onChange(v || "")}
          options={valueSet.map((v) => ({ value: v, label: v }))}
        />
      );
    }
    if (NUMBER_FIELDS.has(key)) {
      return (
        <InputNumber
          size="small"
          disabled={disabled}
          style={{ width: 120 }}
          placeholder="未识别"
          value={value ?? null}
          onChange={(v) => onChange(v)}
        />
      );
    }
    if (LONG_TEXT.has(key)) {
      return (
        <Input.TextArea
          size="small"
          rows={3}
          disabled={disabled}
          placeholder="未识别"
          value={value || ""}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    }
    return (
      <Input
        size="small"
        disabled={disabled}
        placeholder="未识别"
        value={value || ""}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  }

  return (
    <div style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "4px 0" }}>
      <div style={{ width: 96, flex: "0 0 96px", paddingTop: 3 }}>
        <Typography.Text type="secondary" style={{ fontSize: 13 }}>
          {label}
        </Typography.Text>
      </div>
      <div style={{ flex: "1 1 auto", minWidth: 0 }}>
        {control()}
        {conflict && (
          <div style={{ marginTop: 4, fontSize: 12 }}>
            <Tag color="blue">现值</Tag>
            <Typography.Text style={{ fontSize: 12 }}>
              {Array.isArray(conflict.current)
                ? conflict.current.map(itemLabel).join("、")
                : String(conflict.current)}
            </Typography.Text>
            <Typography.Text type="secondary" style={{ fontSize: 12, marginLeft: 8 }}>
              已有值默认保留；采纳 AI 值会覆盖它
            </Typography.Text>
          </div>
        )}
        {suggestOnly && !adopted && envelope?.value != null && (
          <div style={{ marginTop: 4 }}>
            <Tag color="warning">AI 建议</Tag>
            <Typography.Text style={{ fontSize: 12 }}>
              {Array.isArray(envelope.value)
                ? envelope.value.map(itemLabel).join("、")
                : String(envelope.value)}
            </Typography.Text>
            <Button
              type="link"
              size="small"
              icon={<CheckOutlined />}
              disabled={disabled}
              onClick={() => onChange(envelope.value)}
            >
              采纳
            </Button>
          </div>
        )}
      </div>
      <div style={{ flex: "0 0 auto", display: "flex", alignItems: "center", gap: 4 }}>
        {!recognized && (
          <Tag color={required ? "red" : undefined}>
            {required ? "必填未识别" : "可选未识别"}
          </Tag>
        )}
        {envelope && !suggestOnly && confidence > 0 && (
          <Tag color={confidence >= 0.85 ? "green" : "gold"}>{confidence.toFixed(2)}</Tag>
        )}
        <EvidenceBubble envelope={envelope} />
      </div>
    </div>
  );
}
