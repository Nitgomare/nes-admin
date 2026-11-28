import { App as AntdApp, ConfigProvider } from "antd";
import zhCN from "antd/locale/zh_CN";
import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import AppRouter from "./app/router.jsx";
import { AuthProvider } from "./app/AuthContext.jsx";
import DebugBoundary from "./DebugBoundary.jsx";
import "antd/dist/reset.css";
import "./styles/tokens.css";

// 主题 token 与前台设计基线同源（蓝主色 / 圆角 / 中文字体栈），后台整体走 antd 组件体系
const theme = {
  token: {
    colorPrimary: "#168cff",
    colorInfo: "#168cff",
    colorSuccess: "#12a97e",
    colorWarning: "#e08b16",
    colorError: "#e5484d",
    borderRadius: 8,
    fontFamily: 'Inter, "PingFang SC", "Microsoft YaHei", Arial, sans-serif',
  },
  components: {
    Layout: { siderBg: "#101b2d", triggerBg: "#0b1422" },
    Menu: { darkItemBg: "#101b2d", darkSubMenuItemBg: "#0b1422", darkItemSelectedBg: "#1d4ed8" },
  },
};


ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ConfigProvider locale={zhCN} theme={theme}>
      {/* AntdApp 提供 message/modal 的 context，避免静态方法读不到主题与 locale */}
      <AntdApp>
        <BrowserRouter>
          <AuthProvider>
            <DebugBoundary>
              <AppRouter />
            </DebugBoundary>
          </AuthProvider>
        </BrowserRouter>
      </AntdApp>
    </ConfigProvider>
  </React.StrictMode>
);
