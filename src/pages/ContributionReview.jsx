import { Alert, Button, Descriptions, Drawer, Input, Select, Space, Tag, Typography } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { render } from '@shared/markdown/index.js';
import { getContribution, getContributionAsset, listContributions, reviewContribution } from '../api/contributions';
import DataTable from '../components/DataTable.jsx';

const KINDS = { review_package: '综述资料包', hot_analysis: '热点论文分析', research_paper: '个人论文' };
const STATUSES = { draft: '草稿', pending: '审核中', changes: '待修改', published: '已发布', rejected: '未通过' };
const fmt = value => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—';

export default function ContributionReview() {
  const [query, setQuery] = useState({ status: 'pending', kind: '', q: '' });
  const [page, setPage] = useState(1);
  const [state, setState] = useState({ loading: true, items: [], total: 0 });
  const [selected, setSelected] = useState(null);
  const requestId = useRef(0);
  const load = useCallback(() => {
    const request = ++requestId.current;
    setState(s => ({ ...s, loading: true, error: null }));
    listContributions({ ...query, page, page_size: 20 }).then(data => {
      if (request === requestId.current) setState({ ...data, loading: false });
    }).catch(error => { if (request === requestId.current) setState({ loading: false, error, items: [], total: 0 }); });
  }, [query, page]);
  useEffect(() => { load(); return () => { requestId.current++; }; }, [load]);
  const filter = (key, value) => { setQuery(q => ({ ...q, [key]: value })); setPage(1); };
  return <>
    <Space wrap style={{ marginBottom: 16 }}>
      <Select aria-label="投稿类型" style={{ width: 160 }} value={query.kind} onChange={v => filter('kind', v)} options={[{ value: '', label: '全部类型' }, ...Object.entries(KINDS).map(([value, label]) => ({ value, label }))]} />
      <Select aria-label="投稿状态" style={{ width: 140 }} value={query.status} onChange={v => filter('status', v)} options={[{ value: '', label: '全部状态' }, ...Object.entries(STATUSES).map(([value, label]) => ({ value, label }))]} />
      <Input.Search aria-label="搜索投稿标题" placeholder="搜索标题" allowClear onSearch={v => filter('q', v)} style={{ width: 240 }} />
    </Space>
    <DataTable rows={state.items} total={state.total} loading={state.loading} error={state.error} onRetry={load} page={page} onPageChange={setPage} empty="暂无投稿" columns={[
      { key: 'title', title: '标题' }, { key: 'kind', title: '类型', render: r => KINDS[r.kind] || r.kind },
      { key: 'owner_name', title: '投稿者' }, { key: 'submitted_at', title: '提交时间', render: r => fmt(r.submitted_at) },
      { key: 'status', title: '状态', render: r => <Tag>{STATUSES[r.status] || r.status}</Tag> },
      { key: 'action', title: '操作', render: r => <Button type="link" onClick={() => setSelected(r.id)}>{r.status === 'pending' ? '审核' : '查看'}</Button> },
    ]} />
    {selected && <ReviewDetail key={selected} id={selected} onClose={() => setSelected(null)} onReviewed={load} />}
  </>;
}

function ReviewDetail({ id, onClose, onReviewed }) {
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [comment, setComment] = useState('');
  const [documentKey, setDocumentKey] = useState('');
  const [urls, setUrls] = useState({});
  const [assetErrors, setAssetErrors] = useState({});
  const [downloading, setDownloading] = useState({});
  useEffect(() => {
    let alive = true;
    getContribution(id).then(data => alive && setDetail(data)).catch(e => alive && setError(e));
    return () => { alive = false; };
  }, [id]);
  useEffect(() => {
    if (!detail) return;
    let alive = true;
    const created = [];
    setUrls({}); setAssetErrors({});
    const inlineAssets = (detail.assets || []).filter(asset => asset.mime_type?.startsWith('image/') || String(asset.id) === String(detail.pdf_asset_id));
    inlineAssets.forEach(async asset => {
      try {
        const blob = await getContributionAsset(asset.url);
        if (!alive) return;
        const url = URL.createObjectURL(blob); created.push(url);
        setUrls(current => ({ ...current, [asset.id]: url }));
      } catch (error) {
        if (alive) setAssetErrors(current => ({ ...current, [asset.id]: `${asset.name}：${error.message}` }));
      }
    });
    return () => { alive = false; created.forEach(url => URL.revokeObjectURL(url)); };
  }, [detail]);
  const documents = detail?.documents || [];
  const body = documentKey ? documents.find(d => d.key === documentKey)?.content || '' : detail?.body || documents.find(d => /review|正文/i.test(d.key))?.content || documents[0]?.content || '';
  const html = useMemo(() => {
    if (detail?.kind === 'hot_analysis' && detail?.body_format === 'html' && !documentKey) return '';
    const parsed = new DOMParser().parseFromString(render(body,{format:documentKey==='zh_html'?'html':'markdown'}).html, 'text/html');
    parsed.querySelectorAll('img').forEach(img => {
      img.removeAttribute('srcset');
      const path = img.getAttribute('src')?.replace(/^\.\//, '');
      const asset = detail?.assets?.find(a => a.path === path);
      if (asset) { if (urls[asset.id]) img.src = urls[asset.id]; else img.removeAttribute('src'); }
      else if (path && !/^(https?:|data:|\/\/)/i.test(path)) { img.removeAttribute('src'); img.alt = `图片未找到：${path}`; }
    });
    return parsed.body.innerHTML;
  }, [body, urls, detail, documentKey]);
  async function act(action) {
    if (action !== 'approve' && !comment.trim()) { setError(new Error('请填写退回或拒绝的理由')); return; }
    setBusy(true); setError(null);
    try {
      const next = await reviewContribution(id, { action, comment: comment.trim(), version: detail.version });
      setDetail(next); onReviewed();
    } catch (e) {
      if (e.status === 409) {
        setError(new Error('稿件状态或版本已更新，请核对最新内容后重新审核'));
        try { setDetail(await getContribution(id)); onReviewed(); } catch { /* retain snapshot and visible conflict */ }
      } else setError(e);
    } finally { setBusy(false); }
  }
  async function downloadAsset(asset) {
    setDownloading(current => ({ ...current, [asset.id]: true }));
    setAssetErrors(current => { const next = { ...current }; delete next[asset.id]; return next; });
    try {
      const blob = await getContributionAsset(asset.url);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url; link.download = asset.name; document.body.appendChild(link); link.click(); link.remove();
      // Give the browser time to start consuming the download before releasing it.
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setAssetErrors(current => ({ ...current, [asset.id]: `${asset.name}：${error.message}` }));
    } finally { setDownloading(current => ({ ...current, [asset.id]: false })); }
  }
  const pending = detail?.status === 'pending';
  return <Drawer title="个人投稿审核" open onClose={() => { if (!busy) onClose(); }} width="min(100%, 1040px)" footer={<Space wrap style={{ display: 'flex', justifyContent: 'flex-end' }}>
    <Button disabled={busy} onClick={onClose}>关闭</Button>
    {pending && <><Button danger disabled={busy} onClick={() => act('reject')}>拒绝</Button><Button disabled={busy} onClick={() => act('return')}>退回修改</Button><Button type="primary" loading={busy} onClick={() => act('approve')}>通过并发布</Button></>}
  </Space>}>
    {error && <Alert type="error" showIcon title={error.message} style={{ marginBottom: 16 }} />}
    {!detail && !error && <Typography.Text>加载中…</Typography.Text>}
    {detail && <Space orientation="vertical" size={20} style={{ width: '100%' }}>
      <div><Tag>{KINDS[detail.kind]}</Tag><Tag>{STATUSES[detail.status]}</Tag><Typography.Title level={3}>{detail.title}</Typography.Title></div>
      <Descriptions bordered size="small" column={{ xs: 1, sm: 2 }} items={[
        ['author', '作者', detail.author], ['owner_name', '投稿者', detail.owner_name], ['pub_year', '年份', detail.pub_year], ['doi', 'DOI', detail.doi], ['version', '提交版本', detail.version], ['submitted_at', '提交时间', fmt(detail.submitted_at)], ['keywords', '关键词', Array.isArray(detail.keywords) ? detail.keywords.join('、') : detail.keywords], ['summary', '摘要', detail.summary],
      ].map(([key, label, children]) => ({ key, label, children: children || '—' }))} />
      {detail.allow_missing_images && <Alert type="warning" showIcon title="投稿者已确认缺图后继续提交" description={`导入预检记录 ${detail.import_report?.unresolved?.length||0} 处未解析引用，请结合正文与原文 PDF 审核。`} />}
      {detail.review_comment && <Alert type="info" title="审核意见" description={detail.review_comment} />}
      {detail.published_paper_id && <a href={`${import.meta.env.VITE_WEB_URL || window.location.origin}/papers/${detail.published_paper_id}`} target="_blank" rel="noreferrer">查看已发布文章</a>}
      {Object.entries(assetErrors).map(([assetId, message]) => <Alert key={assetId} type="error" title={`附件加载失败：${message}`} />)}
      {detail.cover_asset_id && urls[detail.cover_asset_id] && <img src={urls[detail.cover_asset_id]} alt="投稿封面" style={{ maxWidth: '100%', maxHeight: 320, objectFit: 'contain' }} />}
      {documents.length > 0 && <Select aria-label="选择正文文件" style={{ width: '100%' }} value={documentKey} onChange={setDocumentKey} options={[{ value: '', label: '正文' }, ...documents.map(d => ({ value: d.key, label: d.label || d.key }))]} />}
      {body && (detail.kind === 'hot_analysis' && detail.body_format === 'html' && !documentKey
        ? <iframe title="交互 HTML 审核预览" srcDoc={body} sandbox="allow-scripts allow-popups" style={{width:'100%',height:'min(75vh,760px)',border:'1px solid #dce5f0',borderRadius:8}} />
        : <div className="markdown-body" style={{ width: '100%', overflowWrap: 'anywhere' }} dangerouslySetInnerHTML={{ __html: html }} />)}
      {detail.pdf_asset_id && urls[detail.pdf_asset_id] && <iframe title="投稿 PDF 原文" src={urls[detail.pdf_asset_id]} style={{ width: '100%', height: '65vh', border: '1px solid #dce4ed' }} />}
      {(detail.assets || []).length > 0 && <div><Typography.Title level={5}>附件</Typography.Title><Space wrap>{detail.assets.map(a => urls[a.id] ? <a key={a.id} href={urls[a.id]} download={a.name}>{a.name}</a> : <Button key={a.id} type="link" loading={!!downloading[a.id]} onClick={() => downloadAsset(a)}>{a.name}</Button>)}</Space></div>}
      {pending && <div style={{ width: '100%' }}><Typography.Title level={5}>审核意见（退回、拒绝必填）</Typography.Title><Input.TextArea aria-label="审核意见" rows={3} value={comment} disabled={busy} onChange={e => setComment(e.target.value)} /></div>}
    </Space>}
  </Drawer>;
}
