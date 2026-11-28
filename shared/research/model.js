export const TOOL_LABELS = { review: "AI 生成评述", tech: "AI 技术追踪", citation: "AI 文献追踪" };
export const STATUS_LABELS = { queued: "排队中", running: "生成中", waiting_input: "待选图 / 确认方案", succeeded: "已完成", failed: "生成失败", canceled: "已取消" };
export const STAGES = { queued: "等待执行", parsing: "解析论文", reading: "阅读论文材料", planning: "生成方案", waiting_input: "请确认生成方案", searching: "检索相关文献", verifying: "核验引用证据", generating: "生成正文", checking_figures: "核查图文一致性", checking_style: "整理评述表达", archiving: "整理并保存文件", completed: "生成完成", failed: "执行失败" };
export const isActive = (status) => ["queued", "running"].includes(status);
export const shouldPoll = (task) => isActive(task?.status) || Boolean(task?.assets?.some((a) => a.role === "export" && ["queued", "running"].includes(a.export_status)));
export function submissionIssue({ tool, source, citing = [], paperId }) {
  if (!source && !paperId) return "请上传原论文 PDF";
  if (source && (!source.name.toLowerCase().endsWith(".pdf") || source.size > 50 * 1024 ** 2)) return "原论文须为 PDF，且不超过 50 MiB";
  if (tool === "citation" && !citing.length) return "请补充引用该论文的 PDF 或 ZIP";
  if (citing.length > 50 || citing.reduce((sum, file) => sum + file.size, 0) > 100 * 1024 ** 2) return "引用文件最多 50 份、合计不超过 100 MiB";
  return "";
}
export function exportChoices(text) {
  return [{ format: /!\[[^\]]*\]\(assets\//.test(text) ? "zip" : "md", label: /!\[[^\]]*\]\(assets\//.test(text) ? "Markdown＋图片包" : "Markdown" }, { format: "html", label: "HTML" }, { format: "pdf", label: "PDF" }];
}
