import { createResearchApi } from "../../shared/research/api.js";
import { getToken, clearToken } from "./client.js";
export const researchApi = createResearchApi({
  base: `${import.meta.env.VITE_API_BASE || "/api"}/admin/research`, getToken,
  onUnauthorized: () => { clearToken(); location.assign(`/login?redirect=${encodeURIComponent(location.pathname)}`); },
});
