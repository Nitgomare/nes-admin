import { CheckCircleOutlined, WarningOutlined } from "@ant-design/icons";
import { Tag } from "antd";

/**
 * 红线状态徽标（可信度红线，架构 §4）：
 * block 命中 → 当前只提示人工复核；未校验 → 提示人工复核；已校验无命中 → 通过。
 */
export default function RedlineBadge({ redline, blocked }) {
  if (blocked || redline?.hits?.some((h) => h.level === "block")) {
    return (
      <Tag icon={<WarningOutlined />} color="warning">
        红线提醒 · 待人工复核
      </Tag>
    );
  }
  if (redline && !redline.checked) {
    return (
      <Tag icon={<WarningOutlined />} color="warning">
        未校验 · 需人工复核
      </Tag>
    );
  }
  if (redline?.hits?.length) {
    return (
      <Tag icon={<WarningOutlined />} color="warning">
        已校验 · {redline.hits.length} 条提醒
      </Tag>
    );
  }
  if (redline?.checked) {
    return (
      <Tag icon={<CheckCircleOutlined />} color="success">
        红线通过
      </Tag>
    );
  }
  return <Tag>—</Tag>;
}
