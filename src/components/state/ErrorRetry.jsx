import { Button, Result } from "antd";

/** 错误兜底：只展示可读文案，不暴露堆栈；可重试 */
export default function ErrorRetry({ error, onRetry, title = "内容暂时无法加载" }) {
  const message = typeof error === "string" ? error : error?.message || "请稍后重试";
  return (
    <Result
      status="warning"
      title={title}
      subTitle={message}
      extra={
        onRetry && (
          <Button type="primary" onClick={onRetry}>
            重试
          </Button>
        )
      }
    />
  );
}
