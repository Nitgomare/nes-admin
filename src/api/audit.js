import { api, unwrap } from "./client.js";

export const listAudit = (params) => unwrap(api.get("/admin/audit", { params }));
export const listAuditActions = () => unwrap(api.get("/admin/audit/actions"));
