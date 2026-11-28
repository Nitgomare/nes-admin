import axios from "axios";

export const TOKEN_KEY = "nes_admin_token";

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t) => localStorage.setItem(TOKEN_KEY, t);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE || "/api",
  timeout: 20000,
});

// 注入 JWT + 丢弃空查询参数（"全部角色"等空选项不应发给后端）
api.interceptors.request.use((cfg) => {
  const t = getToken();
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  if (cfg.params) {
    cfg.params = Object.fromEntries(
      Object.entries(cfg.params).filter(([, v]) => v !== "" && v !== null && v !== undefined)
    );
  }
  return cfg;
});

/** 统一响应包 {code,message,data}：成功直接返回 data，失败抛归一化错误 */
api.interceptors.response.use(
  (res) => {
    const body = res.data;
    if (body && typeof body === "object" && "code" in body) {
      if (body.code === 0) return { data: body.data, message: body.message };
      throw normalize(res.status, body);
    }
    return { data: body, message: "ok" };
  },
  (error) => {
    if (!error.response) {
      throw normalize(0, { message: error.code === "ECONNABORTED" ? "请求超时，请重试" : "网络异常，请检查连接" });
    }
    const { status, data } = error.response;
    // 401：令牌失效或账号被停用 → 清理登录态并回到登录页
    if (status === 401) {
      clearToken();
      if (!location.pathname.startsWith("/login")) {
        location.href = `/login?redirect=${encodeURIComponent(location.pathname + location.search)}`;
      }
    }
    throw normalize(status, data);
  }
);

function normalize(status, body) {
  const err = new Error((body && body.message) || "请求失败");
  err.status = status;
  err.data = body && body.data;
  return err;
}

export const unwrap = (p) => p.then((r) => r.data);
