import { Spin } from "antd";

export default function Loading({ label = "加载中…" }) {
  return (
    <div className="state-block">
      <Spin description={label} size="large">
        <div style={{ padding: 24 }} />
      </Spin>
    </div>
  );
}
