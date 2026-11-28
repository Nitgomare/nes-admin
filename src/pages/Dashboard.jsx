import { Button, Card, Col, Row, Space, Statistic, Typography } from "antd";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getDashboard } from "../api/dashboard.js";
import ErrorRetry from "../components/state/ErrorRetry.jsx";
import Loading from "../components/state/Loading.jsx";
import { can, useAuth } from "../app/AuthContext.jsx";

const percent = (v) => `${((v || 0) * 100).toFixed(1)}%`;

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    getDashboard()
      .then(setData)
      .catch(setError)
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  if (loading) return <Loading label="正在统计待办与指标…" />;
  if (error) return <ErrorRetry error={error} onRetry={load} />;

  const { todo, metrics, scope } = data;
  const tiles = [
    { label: "待审核", value: todo.pending_review, to: "/review", perm: ["review", "publish"] },
    { label: "生成中", value: todo.generating, to: "/tasks", perm: ["paper_produce", "view"] },
    { label: "失败任务", value: todo.failed_tasks, to: "/tasks", perm: ["paper_produce", "view"] },
    { label: "退回待改", value: todo.returned, to: "/tasks", perm: ["paper_produce", "view"] },
  ];
  const links = [
    { label: "论文库", to: "/papers", perm: ["paper_produce", "view"] },
    { label: "新建论文", to: "/papers/new", perm: ["paper_produce", "write"] },
    { label: "内容审核", to: "/review", perm: ["review", "publish"] },
    { label: "用户管理", to: "/users", perm: ["user_manage", "manage"] },
    { label: "模型配置", to: "/models", perm: ["model_config", "manage"] },
  ];

  return (
    <Space orientation="vertical" size={16} style={{ width: "100%" }}>
      <Row gutter={[16, 16]}>
        {tiles.map((t) => {
          const clickable = can(user, t.perm[0], t.perm[1]);
          return (
            <Col key={t.label} xs={12} md={6}>
              <Card
                hoverable={clickable}
                onClick={clickable ? () => navigate(t.to) : undefined}
                variant="borderless"
              >
                <Statistic title={t.label} value={t.value} />
              </Card>
            </Col>
          );
        })}
      </Row>

      <Card title={`核心指标${scope === "mine" ? "（仅与我相关）" : ""}`} variant="borderless">
        <Row gutter={[16, 16]}>
          <Col xs={12} md={6}>
            <Statistic title="本周发布合格资料包（北极星）" value={metrics.published_this_week} />
          </Col>
          <Col xs={12} md={6}>
            <Statistic title="累计已发布" value={metrics.published_total} />
          </Col>
          <Col xs={12} md={6}>
            <Statistic title="单篇处理成功率" value={percent(metrics.task_success_rate)} />
          </Col>
          <Col xs={12} md={6}>
            <Statistic
              title="虚构发生率（目标 0）"
              value={percent(metrics.fabrication_rate)}
              styles={metrics.fabrication_rate > 0 ? { content: { color: "#e5484d" } } : undefined}
            />
          </Col>
        </Row>
      </Card>

      <Card title="快捷入口" variant="borderless">
        <Space wrap>
          {links
            .filter((l) => can(user, l.perm[0], l.perm[1]))
            .map((l) => (
              <Button key={l.to} onClick={() => navigate(l.to)}>
                {l.label}
              </Button>
            ))}
        </Space>
        <Typography.Paragraph type="secondary" style={{ margin: "12px 0 0" }}>
          生产链路：上传 PDF / 导入 Markdown → 生成任务 → 论文库在线编辑校对 → 提交审核 → 内容审核发布。
        </Typography.Paragraph>
      </Card>
    </Space>
  );
}
