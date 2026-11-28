import { api, unwrap } from "./client.js";

export const getDashboard = () => unwrap(api.get("/admin/dashboard"));
