import { Alert, Button, Empty, Input, Select, Space, Switch, Tag, Typography } from 'antd';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CONTRIBUTOR_ROLES, getPaperContributors, listContributors, savePaperContributors } from '../../api/editorial';
import ErrorRetry from '../state/ErrorRetry.jsx';
import Loading from '../state/Loading.jsx';
import { useToast } from '../Toast.jsx';

export default function ContributorsForm({ paperId, writable, onDirtyChange }) {
  const toast = useToast();
  const [state, setState] = useState({ loading: true });
  const [directory, setDirectory] = useState([]);
  const [useDefaults, setUseDefaults] = useState(true);
  const [rows, setRows] = useState([]);
  const [customName, setCustomName] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const requestId = useRef(0);
  const load = useCallback(async () => {
    const request = ++requestId.current;
    setState(s => ({ ...s, loading: true, error: null }));
    try {
      const [data, people] = await Promise.all([getPaperContributors(paperId), listContributors()]);
      if (request !== requestId.current) return;
      setDirectory(people); setUseDefaults(data.use_defaults);
      // Seed a custom draft once per load. Explicit assignments retain inactive
      // members so switching display modes never silently removes saved entries.
      setRows(data.use_defaults
        ? (data.resolved || []).map(p => ({ contributor_id: p.id, roles: p.roles?.length ? p.roles : ['contributor'] }))
        : (data.contributors || []));
      setState({ loading: false, data });
    } catch (error) { if (request === requestId.current) setState({ loading: false, error }); }
  }, [paperId]);
  useEffect(() => { load(); return () => { requestId.current++; }; }, [load]);
  const change = next => { setRows(next); onDirtyChange?.(true); setSaveError(null); };
  function mode(value) {
    setUseDefaults(value);
    onDirtyChange?.(true); setSaveError(null);
  }
  function move(index, delta) {
    const next = [...rows]; [next[index], next[index + delta]] = [next[index + delta], next[index]]; change(next);
  }
  function addCustom() {
    const name = customName.trim();
    if (!name || rows.length >= 30) return;
    const normalized = name.toLocaleLowerCase();
    const duplicate = rows.some(row => {
      const existingName = row.name || directory.find(person => person.id === row.contributor_id)?.name;
      return existingName?.trim().toLocaleLowerCase() === normalized;
    });
    if (duplicate) { setSaveError(new Error('本篇已添加同名贡献者。')); return; }
    change([...rows, { name, roles: ['contributor'] }]);
    setCustomName('');
  }
  async function save() {
    if (!useDefaults && rows.some(row => !row.roles.length || (row.contributor_id
      ? !directory.some(p => p.id === row.contributor_id && p.active)
      : !row.name?.trim()))) {
      setSaveError(new Error('请为每人选择至少一个角色，并移除已停用的人员。')); return;
    }
    setSaving(true); setSaveError(null);
    try {
      await savePaperContributors(paperId, { use_defaults: useDefaults, contributors: useDefaults ? [] : rows });
      onDirtyChange?.(false); await load(); toast.success('贡献者已保存并重新加载');
    } catch (error) { setSaveError(error); }
    finally { setSaving(false); }
  }
  if (state.loading) return <Loading label="加载贡献者…" />;
  if (state.error) return <ErrorRetry error={state.error} onRetry={load} />;
  const available = directory.filter(p => p.active && !rows.some(row => row.contributor_id === p.id));
  return <Space orientation="vertical" size={16} style={{ width: '100%', maxWidth: 900 }}>
    <Alert type="info" showIcon title="平台贡献者" description="角色与显示顺序用于前台贡献者卡片。自定义名单留空并保存后，本篇不展示贡献者。" />
    <Space><Switch checked={useDefaults} onChange={mode} disabled={!writable || saving} checkedChildren="默认团队" unCheckedChildren="自定义" /><Typography.Text>{useDefaults ? '跟随默认团队' : '单独配置本篇文献'}</Typography.Text></Space>
    {useDefaults ? <Space wrap>{directory.filter(p => p.active && p.is_default).map(p => <Tag key={p.id}>{p.name}</Tag>)}</Space> : <>
      {!rows.length && <Empty description="此篇文献将不展示贡献者" image={Empty.PRESENTED_IMAGE_SIMPLE} />}
      {rows.map((row, index) => {
        const person = row.contributor_id ? directory.find(p => p.id === row.contributor_id) : { name: row.name, active: true };
        return <Space key={row.contributor_id ?? `custom-${row.name}`} wrap style={{ width: '100%' }}>
          <Typography.Text style={{ minWidth: 130 }}>{index + 1}. {person?.name || `人员 #${row.contributor_id}`}{!person?.active && <Tag color="warning">已停用</Tag>}</Typography.Text>
          <Select aria-label={`${person?.name || '贡献者'}的角色`} mode="multiple" style={{ minWidth: 280 }} value={row.roles} options={CONTRIBUTOR_ROLES} disabled={!writable || saving} onChange={roles => change(rows.map((r, i) => i === index ? { ...r, roles } : r))} />
          {writable && <Space><Button aria-label={`上移${person?.name || '贡献者'}`} disabled={saving || index === 0} onClick={() => move(index, -1)}>上移</Button><Button aria-label={`下移${person?.name || '贡献者'}`} disabled={saving || index === rows.length - 1} onClick={() => move(index, 1)}>下移</Button><Button danger disabled={saving} onClick={() => change(rows.filter((_, i) => i !== index))}>移除</Button></Space>}
        </Space>;
      })}
      {writable && <Select aria-label="添加贡献者" placeholder={rows.length >= 30 ? '最多 30 人' : '选择并添加贡献者'} value={null} style={{ width: 280 }} showSearch optionFilterProp="label" disabled={saving || rows.length >= 30} options={available.map(p => ({ value: p.id, label: p.name }))} onChange={id => change([...rows, { contributor_id: id, roles: ['contributor'] }])} />}
      {writable && <Space.Compact style={{ width: 360, maxWidth: '100%' }}>
        <Input aria-label="自定义贡献者姓名" placeholder="输入名单外的贡献者姓名" maxLength={128} value={customName} disabled={saving || rows.length >= 30} onChange={event => { setCustomName(event.target.value); setSaveError(null); }} onPressEnter={addCustom} />
        <Button disabled={!customName.trim() || saving || rows.length >= 30} onClick={addCustom}>添加姓名</Button>
      </Space.Compact>}
    </>}
    {saveError && <Alert type="error" showIcon title={saveError.message} />}
    {writable && <Button type="primary" loading={saving} onClick={save}>保存贡献者</Button>}
  </Space>;
}
