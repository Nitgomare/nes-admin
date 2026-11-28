import { api, unwrap } from "./client.js";

export const listModels = (params) => unwrap(api.get("/admin/models", { params }));
export const createModel = (payload) => api.post("/admin/models", payload);
export const updateModel = (id, payload) => api.put(`/admin/models/${id}`, payload);
export const deleteModel = (id) => api.delete(`/admin/models/${id}`);
