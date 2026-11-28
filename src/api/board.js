import { api, unwrap } from "./client.js";

/** 榜单运营台（Plan 07 BD-26）：editor 编辑草稿与预览，admin 发布与回滚 */
export const getBoardDraft = (status = "draft") =>
  unwrap(api.get("/admin/board/config", { params: { status } }));
export const saveBoardDraft = (config, note) =>
  unwrap(api.put("/admin/board/config", { config, note }));
export const makeBoardPreview = () => unwrap(api.post("/admin/board/config/preview"));
export const getBoardPreview = (status = "draft") =>
  unwrap(api.get("/admin/board/preview", { params: { status } }));
export const publishBoard = (payload) => unwrap(api.post("/admin/board/config/publish", payload));
export const listBoardVersions = () => unwrap(api.get("/admin/board/versions"));

/** 期刊库（BD-25）——跨论文公共字典，删除仅 admin */
export const listJournals = (q) => unwrap(api.get("/admin/board/journals", { params: { q } }));
export const createJournal = (payload) => unwrap(api.post("/admin/board/journals", payload));
export const updateJournal = (id, payload) => unwrap(api.put(`/admin/board/journals/${id}`, payload));
export const deleteJournal = (id) => unwrap(api.delete(`/admin/board/journals/${id}`));

/** 标签字典（DDL v2：标签 = 详情页关键词，同一份受控词表） */
export const listTags = (q) => unwrap(api.get("/admin/board/tags", { params: { q } }));

/** 指标运维（BD-22 / BD-28） */
export function importMetrics(file, window = "m1") {
  const form = new FormData();
  form.append("file", file);
  return unwrap(
    api.post("/admin/board/metrics/import", form, {
      params: { window },
      headers: { "Content-Type": "multipart/form-data" },
    })
  );
}
export const refreshRanks = (window = "m1", by = "heat") =>
  unwrap(api.post("/admin/board/metrics/refresh-ranks", null, { params: { window, by } }));

/** CSV 模板：表头即后端接受的列，省得运营去翻文档 */
export const METRICS_CSV_TEMPLATE =
  "paper_id,rank_no,rank_prev,heat_score,heat_delta,downloads,citations,source_note\n";
