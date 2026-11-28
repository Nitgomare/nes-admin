import { api, unwrap } from "./client.js";

export const listUsers = (params) => unwrap(api.get("/admin/users", { params }));
export const createUser = (payload) => api.post("/admin/users", payload);
export const updateUser = (id, payload) => api.put(`/admin/users/${id}`, payload);
export const setUserStatus = (id, status) => api.post(`/admin/users/${id}/status`, { status });
export const resetPassword = (id) => unwrap(api.post(`/admin/users/${id}/reset-password`));
