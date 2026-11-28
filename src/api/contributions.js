import { api, unwrap } from "./client.js";

export const listContributions = (params) => unwrap(api.get('/admin/contributions', { params }));
export const getContribution = (id) => unwrap(api.get(`/admin/contributions/${id}`));
export const reviewContribution = (id, body) => unwrap(api.post(`/admin/contributions/${id}/review`, body, { timeout: 120000 }));
export async function getContributionAsset(url) {
  // API asset URLs already contain /api; keep axios from prefixing it twice.
  const response = await api.get(url, { baseURL: '', responseType: 'blob', timeout: 120000 });
  return response.data;
}
