import { api, unwrap } from "./client.js";

/** 首页运营台（HOME-05/06）：editor 编辑草稿与预览，admin 发布与回滚 */
export const getHomeDraft = (status = "draft") =>
  unwrap(api.get("/admin/home/config", { params: { status } }));
export const saveHomeDraft = (config, note) => unwrap(api.put("/admin/home/config", { config, note }));
export const makeHomePreview = () => unwrap(api.post("/admin/home/config/preview"));
export const getHomePreview = (status = "draft") =>
  unwrap(api.get("/admin/home/preview", { params: { status } }));
export const publishHome = (payload) => unwrap(api.post("/admin/home/config/publish", payload));
export const listHomeVersions = () => unwrap(api.get("/admin/home/versions"));

/** 精选位候选：分页取完所有已发布论文，避免旧文献被首屏 100 条截掉。 */
export const listPublishedPapers = async () => {
  const pageSize = 100;
  const params = { status: "published", page_size: pageSize };
  const firstPage = await unwrap(api.get("/papers", { params: { ...params, page: 1 } }));
  const pageCount = Math.ceil((firstPage.total || firstPage.items?.length || 0) / pageSize);
  if (pageCount <= 1) return firstPage;

  const remainingPages = await Promise.all(
    Array.from({ length: pageCount - 1 }, (_, index) =>
      unwrap(api.get("/papers", { params: { ...params, page: index + 2 } }))
    )
  );

  return {
    ...firstPage,
    items: [firstPage.items || [], ...remainingPages.map((page) => page.items || [])].flat(),
  };
};
