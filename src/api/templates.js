import { api, unwrap } from "./client.js";

/** 生成模板（AF-07）：评述 / 文献追踪 / 技术追踪，admin 可增改启停，editor 只读 */
export const listTemplates = (params) => unwrap(api.get("/admin/templates", { params }));
export const createTemplate = (payload) => api.post("/admin/templates", payload);
export const updateTemplate = (id, payload) => api.put(`/admin/templates/${id}`, payload);
export const deleteTemplate = (id) => api.delete(`/admin/templates/${id}`);
