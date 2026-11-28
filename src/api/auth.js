import { api, clearToken, setToken, unwrap } from "./client.js";

export async function login(username, password) {
  const { data } = await api.post("/auth/login", { username, password });
  setToken(data.token.access_token);
  return data.user;
}

export const me = () => unwrap(api.get("/auth/me"));

export async function logout() {
  try {
    await api.post("/auth/logout");
  } finally {
    clearToken();
  }
}

export const changePassword = (old_password, new_password) =>
  api.post("/auth/password", { old_password, new_password }).then((r) => r.message);
