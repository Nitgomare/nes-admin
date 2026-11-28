import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import * as authApi from "../api/auth.js";
import { clearToken, getToken } from "../api/client.js";

const AuthContext = createContext(null);

/** 后台会话：token + me() 拉角色与权限矩阵，驱动菜单与路由守卫 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(getToken()));

  const refresh = useCallback(async () => {
    if (!getToken()) {
      setUser(null);
      setLoading(false);
      return null;
    }
    setLoading(true);
    try {
      const me = await authApi.me();
      setUser(me);
      return me;
    } catch {
      clearToken();
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const signIn = useCallback(async (username, password) => {
    const me = await authApi.login(username, password);
    setUser(me);
    return me;
  }, []);

  const signOut = useCallback(async () => {
    await authApi.logout();
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, refresh, signIn, signOut }),
    [user, loading, refresh, signIn, signOut]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

/** 权限判定：与后端 core/rbac.py 的矩阵同源（me() 下发） */
export const can = (user, module, action = "view") =>
  Boolean(user?.permissions?.[module]?.includes(action));

export const ROLE_LABEL = { admin: "管理员", editor: "编辑", user: "普通用户" };
