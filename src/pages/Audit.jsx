import { Card, DatePicker, Input, Select, Space, Tag, Typography } from "antd";
import { useCallback, useEffect, useState } from "react";
import { listAudit, listAuditActions } from "../api/audit.js";
import DataTable from "../components/DataTable.jsx";

const { RangePicker } = DatePicker;

const fmt = (d) => (d ? new Date(d).toLocaleString("zh-CN", { hour12: false }) : "—");
const ENTITY_OPTIONS = [
  { value: "", label: "全部实体" },
  { value: "paper", label: "文献" },
  { value: "template", label: "模板" },
  { value: "user", label: "用户" },
  { value: "model_config", label: "模型配置" },
  { value: "auth", label: "会话" },
];

export default function Audit() {
  const [query, setQuery] = useState({ actor: "", entity: "", action: "", from: "", to: "" });
  const [page, setPage] = useState(1);
  const [actions, setActions] = useState([]);
  const [state, setState] = useState({ loading: true, error: null, items: [], total: 0 });

  useEffect(() => {
    listAuditActions().then(setActions).catch(() => setActions([]));
  }, []);

  const load = useCallback(() => {
    setState((s) => ({ ...s, loading: true, error: null }));
    const params = Object.fromEntries(Object.entries(query).filter(([, v]) => v));
    listAudit({ ...params, page, page_size: 20 })
      .then((d) => setState({ loading: false, error: null, items: d.items, total: d.total }))
      .catch((e) => setState({ loading: false, error: e, items: [], total: 0 }));
  }, [query, page]);

  useEffect(load, [load]);

  const columns = [
    { key: "created_at", title: "时间", width: 170, render: (r) => fmt(r.created_at) },
    { key: "actor_name", title: "操作人", render: (r) => r.actor_name || "系统/匿名" },
    { key: "action", title: "动作", render: (r) => <Tag>{r.action}</Tag> },
    { key: "entity_type", title: "实体" },
    { key: "entity_id", title: "实体 ID" },
    {
      key: "status",
      title: "状态流转",
      render: (r) => (r.from_status || r.to_status ? `${r.from_status || "—"} → ${r.to_status || "—"}` : "—"),
    },
    { key: "comment", title: "意见 / 备注", render: (r) => r.comment || "—" },
  ];

  const update = (patch) => {
    setPage(1);
    setQuery({ ...query, ...patch });
  };

  return (
    <Card title="审计日志" variant="borderless">
      <Typography.Paragraph type="secondary">
        关键操作（登录、建号、改角色、审核、内容编辑、配置变更）全部留痕；日志仅追加，不可修改或删除。
      </Typography.Paragraph>

      <Space wrap style={{ marginBottom: 16 }}>
        <Input.Search
          allowClear
          placeholder="操作人用户名"
          style={{ width: 200 }}
          value={query.actor}
          onChange={(e) => update({ actor: e.target.value })}
        />
        <Select
          style={{ width: 150 }}
          value={query.entity}
          onChange={(entity) => update({ entity })}
          options={ENTITY_OPTIONS}
        />
        <Select
          style={{ width: 170 }}
          value={query.action}
          onChange={(action) => update({ action })}
          options={[{ value: "", label: "全部动作" }, ...actions.map((a) => ({ value: a, label: a }))]}
        />
        <RangePicker
          showTime
          onChange={(_, [from, to]) => update({ from: from || "", to: to || "" })}
        />
      </Space>

      <DataTable
        columns={columns}
        rows={state.items}
        loading={state.loading}
        error={state.error}
        onRetry={load}
        empty="没有符合条件的审计记录"
        page={page}
        pageSize={20}
        total={state.total}
        onPageChange={setPage}
      />
    </Card>
  );
}
