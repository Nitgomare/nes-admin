import { Alert, Button, Card, Descriptions, Drawer, Form, Input, Select, Space, Table, Tag, Typography } from 'antd';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { listFeedback, updateFeedback } from '../api/editorial';
import { can, useAuth } from '../app/AuthContext.jsx';
import ErrorRetry from '../components/state/ErrorRetry.jsx';
import { useToast } from '../components/Toast.jsx';

const STATUSES = { open: '待处理', in_progress: '处理中', resolved: '已解决' };
const CATEGORIES = { correction: '内容纠错', translation: '翻译问题', citation: '引文问题', file: '文件问题', other: '其他' };
const fmt = value => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—';

export default function PaperFeedback() {
  const { user } = useAuth();
  const writable = can(user, 'paper_produce', 'write');
  const toast = useToast();
  const [query, setQuery] = useState({ status: '', paper_id: '', page: 1, page_size: 20 });
  const [state, setState] = useState({ loading: true, items: [], total: 0 });
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [conflict, setConflict] = useState(false);
  const [form] = Form.useForm();
  const requestId = useRef(0);
  const load = useCallback(async () => {
    const request = ++requestId.current;
    setState(s => ({ ...s, loading: true, error: null }));
    try { const data = await listFeedback(query); if (request === requestId.current) setState({ ...data, loading: false }); }
    catch (error) { if (request === requestId.current) setState({ loading: false, error, items: [], total: 0 }); }
  }, [query]);
  useEffect(() => { load(); return () => { requestId.current++; }; }, [load]);
  function open(row) { setSelected(row); setError(null); setConflict(false); form.setFieldsValue({ status: row.status, reply: row.reply || '' }); }
  async function reloadSelected() {
    setBusy(true);
    try {
      // The list endpoint is the authorized read interface; locate the item within its paper.
      let page = 1, found = null;
      do {
        const data = await listFeedback({ paper_id: selected.paper_id, page, page_size: 50 });
        found = data.items.find(item => item.id === selected.id);
        if (found || page * 50 >= data.total) break;
        page++;
      } while (true);
      if (!found) throw new Error('该反馈已无法读取，请关闭详情并刷新列表');
      open(found); await load();
    } catch (e) { setError(e); }
    finally { setBusy(false); }
  }
  async function save(values) {
    if (conflict) return;
    setBusy(true); setError(null);
    try {
      const data = await updateFeedback(selected.id, { status: values.status, reply: values.reply.trim(), version: selected.version });
      open(data); toast.success('反馈处理结果已保存'); await load();
    } catch (e) {
      if (e.status === 409) { setConflict(true); setError(new Error('此反馈已被其他人更新。请重新加载最新版本，核对后再回复。')); }
      else setError(e);
    } finally { setBusy(false); }
  }
  return <Card variant="borderless" title="问题反馈">
    <Space wrap style={{ marginBottom: 16 }}>
      <Select aria-label="反馈状态" style={{ width: 160 }} value={query.status} onChange={status => setQuery(q => ({ ...q, status, page: 1 }))} options={[{ value: '', label: '全部状态' }, ...Object.entries(STATUSES).map(([value, label]) => ({ value, label }))]} />
      <Input.Search aria-label="筛选文献编号" placeholder="文献编号" allowClear style={{ width: 240 }} onSearch={paper_id => setQuery(q => ({ ...q, paper_id: paper_id.trim(), page: 1 }))} />
      <Button onClick={load} loading={state.loading}>刷新</Button>
    </Space>
    {state.error ? <ErrorRetry error={state.error} onRetry={load} /> : <Table rowKey="id" dataSource={state.items} loading={state.loading} scroll={{ x: 900 }} locale={{ emptyText: '暂无问题反馈' }} pagination={{ current: query.page, pageSize: query.page_size, total: state.total, showSizeChanger: true, onChange: (page, page_size) => setQuery(q => ({ ...q, page: page_size !== q.page_size ? 1 : page, page_size })) }} columns={[
      { title: '文献', dataIndex: 'paper_title', render: (_, row) => <Link to={`/papers/${encodeURIComponent(row.paper_id)}`}>{row.paper_title || row.paper_id}</Link> },
      { title: '收件人', dataIndex: 'contributor_name' }, { title: '提交人', dataIndex: 'reporter_name' },
      { title: '类型', dataIndex: 'category', render: v => CATEGORIES[v] || v },
      { title: '状态', dataIndex: 'status', render: v => <Tag color={v === 'resolved' ? 'success' : 'processing'}>{STATUSES[v] || v}</Tag> },
      { title: '提交时间', dataIndex: 'created_at', render: fmt },
      { title: '操作', key: 'actions', render: (_, row) => <Button type="link" onClick={() => open(row)}>{writable ? '查看 / 回复' : '查看'}</Button> },
    ]} />}
    <Drawer title="反馈详情" open={!!selected} onClose={() => { if (!busy) setSelected(null); }} width="min(100%, 720px)" destroyOnHidden>
      {selected && <Space orientation="vertical" size={20} style={{ width: '100%' }}>
        <Descriptions column={1} bordered size="small" items={[
          { key: 'paper', label: '文献', children: <Link to={`/papers/${encodeURIComponent(selected.paper_id)}`}>{selected.paper_title || selected.paper_id}</Link> },
          { key: 'to', label: '收件人', children: selected.contributor_name }, { key: 'from', label: '提交人', children: selected.reporter_name },
          { key: 'category', label: '类型', children: CATEGORIES[selected.category] || selected.category },
          { key: 'created', label: '提交时间', children: fmt(selected.created_at) }, { key: 'updated', label: '更新时间', children: fmt(selected.updated_at) },
        ]} />
        <div><Typography.Title level={5}>问题内容</Typography.Title><Typography.Paragraph style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{selected.content}</Typography.Paragraph></div>
        {error && <Alert type="error" showIcon title={error.message} action={conflict && <Button loading={busy} onClick={reloadSelected}>重新加载最新版本</Button>} />}
        <Form form={form} layout="vertical" onFinish={save} disabled={!writable || busy || conflict} style={{ width: '100%' }}>
          <Form.Item label="处理状态" name="status" rules={[{ required: true }]}><Select options={Object.entries(STATUSES).map(([value, label]) => ({ value, label }))} /></Form.Item>
          <Form.Item label="站内回复" name="reply"><Input.TextArea rows={5} maxLength={4000} showCount /></Form.Item>
          {writable && <Button type="primary" htmlType="submit" loading={busy} disabled={conflict}>保存处理结果</Button>}
        </Form>
      </Space>}
    </Drawer>
  </Card>;
}
