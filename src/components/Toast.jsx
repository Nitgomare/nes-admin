import { App } from "antd";

/**
 * 全局提示：统一走 antd 的 message（由 main.jsx 的 <App> 提供 context，
 * 因而能拿到主题与中文 locale）。保持 success/error/info 三个方法，
 * 页面里的 `useToast()` 调用方式不变。
 */
export function useToast() {
  const { message } = App.useApp();
  return {
    success: (text) => message.success(text),
    error: (text) => message.error(text),
    info: (text) => message.info(text),
  };
}

/**
 * 确认弹窗：同样走 App context（antd 的 `Modal.confirm` 静态方法读不到 ConfigProvider
 * 的主题与 locale，会退化成默认英文按钮与默认主色）。
 */
export function useDialog() {
  const { modal } = App.useApp();
  return modal;
}

export default useToast;
