import { api, unwrap } from "./client.js";

export const listContributors = () => unwrap(api.get('/admin/contributors'));
export const createContributor = body => unwrap(api.post('/admin/contributors', body));
export const updateContributor = (id, body) => unwrap(api.put(`/admin/contributors/${id}`, body));
export const searchContributorAccounts = q => unwrap(api.get('/admin/contributors/accounts', { params: { q } }));
export const getPaperContributors = id => unwrap(api.get(`/admin/papers/${encodeURIComponent(id)}/contributors`));
export const savePaperContributors = (id, body) => unwrap(api.put(`/admin/papers/${encodeURIComponent(id)}/contributors`, body));
export const listFeedback = params => unwrap(api.get('/admin/feedback', { params }));
export const updateFeedback = (id, body) => unwrap(api.patch(`/feedback/${id}`, body));

export const CONTRIBUTOR_ROLES = [
  { value: 'publisher', label: '发布人' }, { value: 'editor', label: '编辑' },
  { value: 'reviewer', label: '审核' }, { value: 'author', label: '原作者' },
  { value: 'contributor', label: '贡献者' },
];
