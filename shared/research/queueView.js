import { STATUS_LABELS } from "./model.js";

export const taskLabel = (task) => task?.status === "waiting_input" && task?.tool === "review"
  ? "待选图" : STATUS_LABELS[task?.status] || "未生成";
export const queueIsActive = (counts = {}) => Boolean(counts.queued || counts.running);
export function formatElapsed(task, now = Date.now()) {
  if (!task.started_at) return "—";
  const seconds = Math.max(0, Math.floor(((task.finished_at ? new Date(task.finished_at).getTime() : now) - new Date(task.started_at).getTime()) / 1000));
  return seconds >= 60 ? `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒` : `${seconds} 秒`;
}
