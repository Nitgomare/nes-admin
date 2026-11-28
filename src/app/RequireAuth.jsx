import { Navigate, useLocation } from "react-router-dom";
import { getToken } from "../api/client.js";
import Loading from "../components/state/Loading.jsx";
import Forbidden from "../components/state/Forbidden.jsx";
import { can, useAuth } from "./AuthContext.jsx";

/**
 * 路由守卫：无 token → 登录页（带回跳）；令牌失效/账号停用 → 同上；
 * 角色不符 → 403 提示（后端同样强校验，前端隐藏 ≠ 后端放行）。
 */
export default function RequireAuth({ children, module, action = "view" }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (!getToken()) {
    return <Navigate to={`/login?redirect=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }
  if (loading) return <Loading label="正在校验登录状态…" />;
  if (!user) {
    return <Navigate to={`/login?redirect=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }
  if (module && !can(user, module, action)) return <Forbidden />;
  return children;
}
