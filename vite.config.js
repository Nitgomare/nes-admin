import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";

// 后端地址通过环境变量配置，避免把具体服务器地址写进仓库
// 用法：在项目根目录建 .env.local，写入 VITE_API_PROXY_TARGET=http://your-backend:8000
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const target = env.VITE_API_PROXY_TARGET || "http://127.0.0.1:8000";

  return {
    plugins: [react()],
    resolve: {
      alias: [
        // 用 find/replacement 精确匹配，避免 @shared 被其他插件当作外部 url
        {
          find: /^@shared\//,
          replacement: fileURLToPath(new URL("./shared/", import.meta.url)),
        },
      ],
    },
    server: {
      port: 5174,
      proxy: {
        "/api": {
          target,
          changeOrigin: true,
        },
      },
    },
  };
});
