import { Button, Result } from "antd";
import { useNavigate } from "react-router-dom";

export default function Forbidden() {
  const navigate = useNavigate();
  return (
    <Result
      status="403"
      title="没有该模块的访问权限"
      subTitle="如需权限请联系管理员分配角色。"
      extra={
        <Button type="primary" onClick={() => navigate("/")}>
          返回控制台
        </Button>
      }
    />
  );
}
