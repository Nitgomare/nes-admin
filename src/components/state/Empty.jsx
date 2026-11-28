import { Empty as AntdEmpty, Typography } from "antd";

export default function Empty({ title = "暂无数据", hint, action }) {
  return (
    <AntdEmpty
      image={AntdEmpty.PRESENTED_IMAGE_SIMPLE}
      description={
        <>
          <div>{title}</div>
          {hint && <Typography.Text type="secondary">{hint}</Typography.Text>}
        </>
      }
    >
      {action}
    </AntdEmpty>
  );
}
