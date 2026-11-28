import { api, unwrap } from "./client.js";

/**
 * 媒体库（Plan 06 · FS-07/FS-08）。
 *
 * 上传按文件类型选择路径：
 * - 图片走服务端上传，避免浏览器依赖 MinIO 公网地址与跨域配置；
 * - 其他文件若 `mode="presign"`，浏览器直接 PUT 到对象存储；
 * - `mode="direct"`：后端不支持签名（本地开发的 local 存储），改走服务端上传。
 * 两条路都由 `uploadMedia` 内部处理，页面只管调它。
 */

export const listMedia = (params) => unwrap(api.get("/admin/media", { params }));
export const updateMedia = (mediaId, payload) => api.patch(`/admin/media/${mediaId}`, payload);
export const deleteMedia = (mediaId, purge = false) =>
  api.delete(`/admin/media/${mediaId}`, { params: { purge } });
export const mediaRefs = (mediaId) => unwrap(api.get(`/admin/media/${mediaId}/refs`));
export const storageHealth = () => unwrap(api.get("/admin/storage/health"));

const presignMedia = (payload) => unwrap(api.post("/admin/media/presign", payload));

/** 服务端上传（multipart）。onProgress 传 0~100。 */
function uploadViaServer({ file, visibility, title, alt_text }, onProgress) {
  const form = new FormData();
  form.append("file", file);
  form.append("visibility", visibility || "public");
  if (title) form.append("title", title);
  if (alt_text) form.append("alt_text", alt_text);
  return unwrap(
    api.post("/admin/media", form, {
      // 大文件走服务端时也可能慢，放宽超时；进度由 axios 上报
      timeout: 0,
      onUploadProgress: (e) =>
        onProgress?.(e.total ? Math.round((e.loaded / e.total) * 100) : 0),
    })
  );
}

/** 直传：PUT 到对象存储后再回后端登记。用原生 XHR 才拿得到上传进度。 */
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

export async function uploadMedia({ file, visibility = "public", title, alt_text }, onProgress) {
  const isImage = file.type.startsWith("image/") || /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i.test(file.name);
  if (isImage) {
    return uploadViaServer({ file, visibility, title, alt_text }, onProgress);
  }

  const ticket = await presignMedia({
    file_name: file.name,
    mime_type: file.type || undefined,
    size: file.size,
  });

  if (ticket.mode !== "presign" || !ticket.upload_url) {
    return uploadViaServer({ file, visibility, title, alt_text }, onProgress);
  }

  if (ticket.max_bytes && file.size > ticket.max_bytes) {
    throw new Error(`文件超过 ${Math.floor(ticket.max_bytes / 1024 / 1024)}MB 上限`);
  }

  await putToStorage(ticket.upload_url, file, ticket.headers, onProgress);
  // 登记前后端会重新读一遍对象校验：直传绕过了后端，客户端说什么都不能信
  return unwrap(
    api.post("/admin/media/complete", {
      key: ticket.key,
      file_name: file.name,
      visibility,
      title,
      alt_text,
    })
  );
}
