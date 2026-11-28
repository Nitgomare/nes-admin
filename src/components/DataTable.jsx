import { Table } from "antd";
import Empty from "./state/Empty.jsx";
import ErrorRetry from "./state/ErrorRetry.jsx";

/**
 * 列表统一封装：antd Table + 加载 / 错误 / 空态兜底 + 后端分页。
 *
 * 保留既有列契约 `{ key, title, width, render(row) }`（各页面沿用），
 * 内部适配成 antd 的 `render(value, record)`——这样换 UI 库不必改十几个页面的列定义。
 */
export default function DataTable({
  columns,
  rows = [],
  // antd 6 已弃用 rowKey 的 index 入参；无 id 的列表由调用方显式传 rowKey
  rowKey = (r) => r.id ?? r.key,
  loading,
  error,
  onRetry,
  empty = "暂无数据",
  page,
  pageSize = 20,
  total,
  onPageChange,
  size = "middle",
  scroll,
  // 批量操作支持：传入 selectedKeys / onSelectionChange 即开启勾选列
  selectedKeys,
  onSelectionChange,
  rowSelectable,
}) {
  if (error) return <ErrorRetry error={error} onRetry={onRetry} />;

  const rowSelection = onSelectionChange
    ? {
        // antd 6 的 selectedRowKeys 必须是基础类型数组；若上游传入对象（record），
        // 内部比较会恒为不相等，导致「点一行却全选」的错乱。
        selectedRowKeys: (selectedKeys || []).map((k) =>
          k && typeof k === "object" ? (k.paper_id ?? k.id ?? k.key) : k
        ),
        onChange: (keys) => onSelectionChange(keys),
        getCheckboxProps: rowSelectable
          ? (record) => ({ disabled: !rowSelectable(record) })
          : undefined,
      }
    : undefined;

  const antColumns = columns.map((c) => ({
    key: c.key,
    title: c.title,
    width: c.width,
    fixed: c.fixed,
    dataIndex: c.render ? undefined : c.key,
    render: c.render ? (_, record) => c.render(record) : (value) => value ?? "—",
  }));

  return (
    <Table
      rowKey={rowKey}
      columns={antColumns}
      dataSource={rows}
      loading={loading}
      size={size}
      rowSelection={rowSelection}
      scroll={scroll || { x: "max-content" }}
      locale={{ emptyText: <Empty title={empty} /> }}
      pagination={
        onPageChange
          ? {
              current: page,
              pageSize,
              total,
              showSizeChanger: false,
              showTotal: (t) => `共 ${t} 条`,
              onChange: onPageChange,
            }
          : false
      }
    />
  );
}
