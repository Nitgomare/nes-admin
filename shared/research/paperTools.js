// The three paper outputs are produced by the existing research tools.
export const PAPER_TOOLS = {
  review: { fileType: "review_md", label: "文章评述", sequence: "⑤" },
  citation: { fileType: "citation_md", label: "文献追踪", sequence: "⑥" },
  tech: { fileType: "tech_md", label: "技术追踪", sequence: "⑦" },
};

export function paperAdoption(task, paperTarget) {
  const target = PAPER_TOOLS[task?.tool];
  if (!target || !task.source_paper_id || (paperTarget && paperTarget.paperId !== task.source_paper_id)) return null;
  const paperVersion = paperTarget?.version ?? task.source_paper_version;
  const alreadyAdopted = task.paper_result?.content_version === task.content_version;
  return { ...target, paperVersion, alreadyAdopted,
    available: task.status === "succeeded" && task.content_version > 0 && Number.isInteger(paperVersion) && paperVersion > 0
      && Boolean(task.paper_generation_context)
      && (task.options?.language || "zh") === "zh" && !alreadyAdopted };
}

export function latestPaperTasks(items, paperId) {
  const latest = {};
  for (const task of items || []) {
    if (task.source_paper_id !== paperId || !PAPER_TOOLS[task.tool]) continue;
    if (!latest[task.tool] || new Date(task.created_at) > new Date(latest[task.tool].created_at)) latest[task.tool] = task;
  }
  return latest;
}
