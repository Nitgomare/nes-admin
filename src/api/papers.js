import { api, unwrap } from "./client.js";



/** 论文工作台（AF-02 ~ AF-05）：建包 / 补件 / 重跑 / 提交 / 任务日志 */

export const listPapers = (params) => unwrap(api.get("/admin/papers", { params }));

export const getPaper = (id, window) =>

  unwrap(api.get(`/admin/papers/${id}`, window ? { params: { window } } : undefined));

export const getPaperCitations = (id) => unwrap(api.get(`/papers/${id}/citations`));

export const saveReviewCredits = (id, payload) => unwrap(api.put(`/admin/papers/${id}/review-credits`, payload));

export const updatePaper = (id, payload) => api.patch(`/admin/papers/${id}`, payload);



/**

 * 删除整篇论文（仅 admin）。

 *

 * 硬删除：主表、著录/指标/引文/图表等全部从属表，以及对象存储里 `{paperId}/` 前缀下的

 * 所有文件（8 件套 + 插图 + paper.json）一起抹掉，不可撤销。

 *

 * `force` 只为已发布的论文准备——删了前台立刻少一篇，后端要求显式确认，否则 409。

 */

export const deletePaper = (id, force = false) =>

  unwrap(api.delete(`/admin/papers/${id}`, { params: { force } }));



/**

 * 建空资料包（Plan 12 · 「从编辑开始」）。

 *

 * 后台两条创建路径之一（另一条是 `inspectZip` / `commitZip` 的 ZIP 整包导入）。

 * 只录基本信息就落一条草稿，产物之后在「文档与文件」页签逐件补 —— 先拿到 `paper_id`，

 * 后面每一步都是可断点续做的增量保存。

 */

export const createPaper = (payload) => unwrap(api.post("/admin/papers", payload));



/**

 * 上传 / 替换 ① 英文原文 PDF（Plan 12 B2）。

 *

 * 优先直传：浏览器 PUT 到对象存储，再回后端挂到资料包上 —— 80MB 的原文不经后端内存。

 * 后端不支持签名（本地 local 存储）时自动回落 multipart。两条路的返回体一致。

 *

 * 不升论文版本、不改状态、不作废红线：原文是溯源基准，不参与正文渲染。

 */

export async function uploadSourcePdf(paperId, file, onProgress) {

  let ticket = null;

  try {

    ticket = await unwrap(

      api.post("/admin/papers/upload/presign", { file_name: file.name, size: file.size })

    );

  } catch {

    ticket = null; // 签发失败不该让上传整体失败，回落服务端上传

  }



  if (ticket?.mode === "presign" && ticket.upload_url) {

    if (ticket.max_bytes && file.size > ticket.max_bytes) {

      throw new Error(`PDF 超过 ${Math.floor(ticket.max_bytes / 1024 / 1024)}MB 上限`);

    }

    await putToStorage(ticket.upload_url, file, ticket.headers, onProgress);

    return unwrap(

      api.post(`/admin/papers/${paperId}/source-pdf/complete`, {

        key: ticket.key,

        file_name: file.name,

      })

    );

  }



  const form = new FormData();

  form.append("file", file);

  return unwrap(

    api.post(`/admin/papers/${paperId}/source-pdf`, form, {

      headers: { "Content-Type": "multipart/form-data" },

      timeout: 0, // 80MB 走后端可能很慢，不能让默认 20s 超时把它掐掉

      onUploadProgress: (e) =>

        onProgress?.(e.total ? Math.round((e.loaded / e.total) * 100) : 0),

    })

  );

}



/** 用 AI 生成 7 项产物（Plan 12 B3）：需 ① 原文在位、状态可编辑、无未结束任务 */

export const generateAll = (id) => unwrap(api.post(`/admin/papers/${id}/generate`));



/** 直传：用原生 XHR 才拿得到上传进度 */

function putToStorage(url, file, headers, onProgress) {

  return new Promise((resolve, reject) => {

    const xhr = new XMLHttpRequest();

    xhr.open("PUT", url, true);

    Object.entries(headers || {}).forEach(([k, v]) => v && xhr.setRequestHeader(k, v));

    xhr.upload.onprogress = (e) =>

      onProgress?.(e.lengthComputable ? Math.round((e.loaded / e.total) * 100) : 0);

    xhr.onload = () =>

      xhr.status >= 200 && xhr.status < 300

        ? resolve()

        : reject(new Error(`直传失败（HTTP ${xhr.status}），请检查对象存储的 CORS 配置`));

    xhr.onerror = () => reject(new Error("直传失败：无法连接对象存储（CORS 或网络问题）"));

    xhr.send(file);

  });

}



/** 上传文件覆盖某个产物（与在线编辑同一套语义） */

export function uploadContent(id, fileType, file, onProgress) {

  const form = new FormData();

  form.append("file", file);

  return unwrap(

    api.post(`/admin/papers/${id}/content/${fileType}/upload`, form, {

      headers: { "Content-Type": "multipart/form-data" },

      timeout: 0, // 大体积译稿可能超过默认 20s，不能让上传被客户端提前掐断

      onUploadProgress: (e) =>

        onProgress?.(e.total ? Math.round((e.loaded / e.total) * 100) : 0),

    })

  );

}



/**

 * 下载单件产物（Plan 12：「文档与文件」清单每行的「下载」）。

 *

 * 必须走 axios 而不是 `<a href>`：未发布论文的产物路由要鉴权，而浏览器发起的

 * 普通链接请求带不了 Bearer 头（`grantAssets` 那张 Cookie 只覆盖 assets 路径）。

 * 取回 Blob 再本地存盘，PDF 与 Markdown 走同一条路。

 */

export async function downloadDocument(id, fileType, fileName) {

  const blob = await unwrap(

    api.get(`/papers/${id}/files/${fileType}/raw`, { responseType: "blob", timeout: 0 })

  );

  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");

  link.href = url;

  link.download = fileName || `${id}-${fileType}`;

  link.click();

  URL.revokeObjectURL(url);

}



/** 产物正文的读写（后台 Markdown 编辑） */

export const getContent = (id, fileType) => unwrap(api.get(`/admin/papers/${id}/content/${fileType}`));

export const saveContent = (id, fileType, content, comment) =>

  unwrap(api.put(`/admin/papers/${id}/content/${fileType}`, { content, comment: comment || null }));



export const regenerate = (id, taskType) =>

  unwrap(api.post(`/admin/papers/${id}/regenerate`, null, { params: { task_type: taskType } }));



export const submitForReview = (id, comment) =>

  unwrap(api.post(`/admin/papers/${id}/submit`, { comment: comment || null }));



export const listGenTasks = (params) => unwrap(api.get("/admin/gentasks", { params }));



/* ------------------------------------------------------------------ Plan 07/08

 * 著录信息 / 指标 / 引文 / 图表：都不走「产物保存」那条语义 ——

 * 它们不会让文章版本 +1、不会作废红线结论、不会把已发布内容下架。

 * DDL v2 起书目并在 papers 里，机构/标签/作者在关联表，指标拆

 * paper_stats（平台自采）+ paper_metrics（外部导入）。

 */



/** 著录信息（英文标题 / 作者 / 期刊 / 卷期 / DOI / 发表年 / 基金 …） */

export const saveBiblio = (id, payload) => unwrap(api.put(`/admin/papers/${id}/biblio`, payload));



/** 指标与榜位（sourceNote 必填，后端会拒绝无来源的写入） */

export const saveMetrics = (id, payload, window = "m1") =>

  unwrap(api.put(`/admin/papers/${id}/metrics`, payload, { params: { window } }));



/** 参考文献 / 引证文献 */

export const listRefs = (id, kind, page = 1, pageSize = 50) =>

  unwrap(api.get(`/admin/papers/${id}/refs`, { params: { kind, page, page_size: pageSize } }));

export const createRef = (id, kind, payload) =>

  unwrap(api.post(`/admin/papers/${id}/refs`, payload, { params: { kind } }));

export const updateRef = (id, refId, payload) =>

  unwrap(api.put(`/admin/papers/${id}/refs/${refId}`, payload));

export const deleteRef = (id, refId) => unwrap(api.delete(`/admin/papers/${id}/refs/${refId}`));

export const importRefs = (id, payload) =>

  unwrap(api.post(`/admin/papers/${id}/refs/import`, payload));



/** 图表：图注改过即标记 manual，「从资料包同步」不会再覆盖它 */

export const listFigures = (id) => unwrap(api.get(`/admin/papers/${id}/figures`));

export const updateFigure = (id, figureId, payload) =>

  unwrap(api.put(`/admin/papers/${id}/figures/${figureId}`, payload));

export const syncFigures = (id) => unwrap(api.post(`/admin/papers/${id}/figures/sync`));



/* ------------------------------------------------------------------ Plan 09

 * ZIP 数据包导入 + 图片资产管理。

 *

 * ZIP 走**两阶段**：inspect 只读不写、返回 ticket 与识别报告；用户在预览页确认/调整

 * 映射后再 commit。ticket 15 分钟有效、用过即失效，不能重放。

 */



/** ZIP 预检：不传 paperId = 新建文章；传了 = 向已有资料包追加（D4） */

export function inspectZip(file, paperId, onProgress) {

  const form = new FormData();

  form.append("file", file);

  const url = paperId

    ? `/admin/papers/${paperId}/import/zip/inspect`

    : "/admin/papers/import/zip/inspect";

  return unwrap(

    api.post(url, form, {

      headers: { "Content-Type": "multipart/form-data" },

      timeout: 0, // 200MB 的包走后端可能很慢，不能让默认 20s 超时把它掐掉

      onUploadProgress: (e) =>

        onProgress?.(e.total ? Math.round((e.loaded / e.total) * 100) : 0),

    })

  );

}



/**

 * 对已预检的包重新识别字段（Plan 13）。

 *

 * 不重传 ZIP —— 它还在 tmp 桶里。`mappings` 带上用户当前的调整：刚把某个文件从「忽略」

 * 改成「中文译稿」，重识别就该把那份译稿也送进模型。

 */

export function extractZipMeta(ticket, mappings, paperId) {

  const url = paperId

    ? `/admin/papers/${paperId}/import/zip/extract`

    : "/admin/papers/import/zip/extract";

  return unwrap(api.post(url, { ticket, mappings }, { timeout: 0 }));

}



/** ZIP 落库：payload = { ticket, mappings, ignore_unresolved, meta, ...元数据 } */

export function commitZip(payload, paperId) {

  const url = paperId

    ? `/admin/papers/${paperId}/import/zip/commit`

    : "/admin/papers/import/zip/commit";

  return unwrap(api.post(url, payload, { timeout: 0 }));

}



/** 图片资产：与「图表」同一张表的两个视图，role 留空即取全部 */

export const listAssets = (id, role) =>

  unwrap(api.get(`/admin/papers/${id}/assets`, role ? { params: { role } } : undefined));



export function uploadAssets(id, files, role = "inline") {

  const form = new FormData();

  Array.from(files).forEach((f) => form.append("files", f));

  form.append("role", role);

  return unwrap(

    api.post(`/admin/papers/${id}/assets`, form, {

      headers: { "Content-Type": "multipart/form-data" },

      timeout: 0,

    })

  );

}



export const patchAsset = (id, assetId, payload) =>

  unwrap(api.patch(`/admin/papers/${id}/assets/${assetId}`, payload));



/** 被正文引用的图必须 force=true 才删得掉（否则后端 409） */

export const deleteAsset = (id, assetId, force = false) =>

  unwrap(api.delete(`/admin/papers/${id}/assets/${assetId}`, { params: { force } }));



export const recountAssets = (id) => unwrap(api.post(`/admin/papers/${id}/assets/recount`));



/**

 * 换取编辑期图片读取凭据。

 *

 * 预览区与资产列表里的 `<img src>` 由浏览器直接发起，**带不了 Authorization 头**，

 * 未发布论文的 assets 路由于是一律 404 —— 编辑期满屏破图。这里用 Bearer 换一张

 * Path 限定、httpOnly、一小时过期的 Cookie，之后 `<img>` 自动带上它。

 *

 * `withCredentials` 必须开：跨端口开发（5174 → 8000）时不开就不会写 Cookie。

 * 资源地址本身一个字符都不用变，后台预览与前台渲染才可能逐节点一致。

 */

export const grantAssets = (id) =>

  unwrap(api.post(`/admin/papers/${id}/assets/grant`, null, { withCredentials: true }));

