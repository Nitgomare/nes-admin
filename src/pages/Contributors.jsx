import { Alert, Button, Card, Form, Input, Modal, Popconfirm, Select, Space, Switch, Table, Tag, Typography } from 'antd';
import { useCallback, useEffect, useRef, useState } from 'react';
import { can, useAuth } from '../app/AuthContext.jsx';
import { createContributor, listContributors, searchContributorAccounts, updateContributor } from '../api/editorial';
import ErrorRetry from '../components/state/ErrorRetry.jsx';
import { useToast } from '../components/Toast.jsx';

export default function Contributors() {
  const { user } = useAuth();
  const writable = can(user, 'paper_produce', 'write');
  const toast = useToast();
  const [state, setState] = useState({ loading: true, items: [] });
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [mutationError, setMutationError] = useState(null);
  const [form] = Form.useForm();
  const [accounts, setAccounts] = useState([]);
  const [accountLoading, setAccountLoading] = useState(false);
  const [accountError, setAccountError] = useState(null);
  const accountRequest = useRef(0);
  const listRequest = useRef(0);
  const accountQuery = useRef('');
  const load = useCallback(async () => {
    const request = ++listRequest.current;
    setState(s => ({ ...s, loading: true, error: null }));
    try { const items = await listContributors(); if (request === listRequest.current) setState({ loading: false, items }); }
    catch (error) { if (request === listRequest.current) setState({ loading: false, items: [], error }); }
  }, []);
  useEffect(() => { load(); return () => { listRequest.current++; accountRequest.current++; }; }, [load]);
  async function searchAccounts(q = '') {
    accountQuery.current = q;
    const request = ++accountRequest.current;
    setAccountLoading(true); setAccountError(null);
    try { const data = await searchContributorAccounts(q); if (request === accountRequest.current) setAccounts(data.slice(0, 50)); }
    catch (error) { if (request === accountRequest.current) setAccountError(error); }
    finally { if (request === accountRequest.current) setAccountLoading(false); }
  }
  function edit(row = {}) {
    setMutationError(null); setEditing(row); setAccounts([]);
    form.resetFields();
    form.setFieldsValue({ name: '', bio: '', active: true, is_default: false, ...row });
    searchAccounts();
  }
  async function save(values) {
    setBusy(true); setMutationError(null);
    const body = { name: values.name.trim(), bio: (values.bio || '').trim(), user_id: values.user_id ?? null, active: values.active, is_default: values.is_default };
    try {
      if (editing.id) await updateContributor(editing.id, body); else await createContributor(body);
      toast.success('贡献者已保存'); setEditing(null); await load();
    } catch (error) { setMutationError(error); }
    finally { setBusy(false); }
  }
  async function toggle(row) {
    setBusy(true); setMutationError(null);
    try { await updateContributor(row.id, { name: row.name, bio: row.bio || '', user_id: row.user_id ?? null, active: !row.active, is_default: row.is_default }); await load(); }
    catch (error) { setMutationError(error); }
    finally { setBusy(false); }
  }
  const options = accounts.map(a => ({ value: a.id, label: `${a.username}（#${a.id}）` }));
  if (editing?.user_id != null && !accounts.some(a => a.id === editing.user_id)) options.unshift({ value: editing.user_id, label: `已绑定账号 #${editing.user_id}` });
  return <Card variant="borderless" title="贡献者名录" extra={writable && <Button type="primary" onClick={() => edit()}>新增贡献者</Button>}>
    <Typography.Paragraph type="secondary">默认团队用于未单独配置的文献。绑定注册账号后，该账号可接收并处理发给此人的站内问题。</Typography.Paragraph>
    {mutationError && editing === null && <Alert type="error" showIcon title={mutationError.message} style={{ marginBottom: 16 }} />}
    {state.error ? <ErrorRetry error={state.error} onRetry={load} /> : <Table rowKey="id" loading={state.loading} dataSource={state.items} scroll={{ x: 780 }} pagination={{ pageSize: 20 }} locale={{ emptyText: '暂无贡献者' }} columns={[
      { title: '姓名', dataIndex: 'name' }, { title: '简介', dataIndex: 'bio', ellipsis: true },
      { title: '绑定账号', dataIndex: 'user_id', render: id => id == null ? '未绑定' : `#${id}` },
      { title: '默认团队', dataIndex: 'is_default', render: value => value ? <Tag color="blue">默认成员</Tag> : '—' },
      { title: '状态', dataIndex: 'active', render: value => <Tag color={value ? 'success' : 'default'}>{value ? '启用' : '停用'}</Tag> },
      ...(writable ? [{ title: '操作', key: 'actions', render: (_, row) => <Space><Button type="link" disabled={busy} onClick={() => edit(row)}>编辑 / 绑定账号</Button><Popconfirm title={row.active ? '停用后不再展示此人，历史反馈仍保留。' : '启用这位贡献者？'} onConfirm={() => toggle(row)}><Button type="link" danger={row.active} disabled={busy}>{row.active ? '停用' : '启用'}</Button></Popconfirm></Space> }] : []),
    ]} />}
    <Modal open={editing !== null} title={editing?.id ? '编辑贡献者' : '新增贡献者'} onCancel={() => { if (!busy) { setEditing(null); accountRequest.current++; } }} onOk={() => form.submit()} confirmLoading={busy} destroyOnHidden>
      {mutationError && <Alert type="error" showIcon title={mutationError.message} style={{ marginBottom: 16 }} />}
      <Form form={form} layout="vertical" onFinish={save} disabled={busy}>
        <Form.Item label="姓名" name="name" rules={[{ required: true, whitespace: true, message: '请填写姓名' }, { max: 128 }]}><Input maxLength={128} /></Form.Item>
        <Form.Item label="简介" name="bio"><Input.TextArea rows={3} maxLength={500} showCount /></Form.Item>
        <Form.Item label="绑定注册账号" name="user_id" extra="可搜索最多 50 个启用账号；清空可解绑，不会按姓名自动绑定。"><Select allowClear showSearch filterOption={false} onSearch={searchAccounts} loading={accountLoading} options={options} placeholder="搜索账号" /></Form.Item>
        {accountError && <Alert type="error" title={accountError.message} action={<Button size="small" onClick={() => searchAccounts(accountQuery.current)}>重试</Button>} style={{ marginBottom: 16 }} />}
        <Form.Item name="active" label="启用" valuePropName="checked"><Switch /></Form.Item>
        <Form.Item name="is_default" label="加入默认团队" valuePropName="checked"><Switch /></Form.Item>
      </Form>
    </Modal>
  </Card>;
}
