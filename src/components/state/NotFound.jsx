import { Button, Result } from "antd";
import { useNavigate } from "react-router-dom";

export default function NotFound() {
  const navigate = useNavigate();
  return (
    <Result
      status="404"
      title="页面不存在"
      subTitle="链接可能已变更或被移除。"
      extra={
        <Button type="primary" onClick={() => navigate("/")}>
          返回控制台
        </Button>
      }
    />
  );
}
