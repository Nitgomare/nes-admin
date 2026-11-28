import { api, unwrap } from "./client.js";

export const listWindResources = (params) =>
  unwrap(api.get("/admin/wind/resources", { params }));

export const getWindResource = (id) =>
  unwrap(api.get(`/admin/wind/resources/${id}`));

export const createWindResource = (payload) =>
  unwrap(api.post("/admin/wind/resources", payload));

export const updateWindResource = (id, payload) =>
  unwrap(api.put(`/admin/wind/resources/${id}`, payload));

export const publishWindResource = (id) =>
  unwrap(api.post(`/admin/wind/resources/${id}/bind`, null));

export const archiveWindResource = (id) =>
  unwrap(api.post(`/admin/wind/resources/${id}/unbind`, null));

export const attachWindFile = (id, payload) =>
  unwrap(api.post(`/admin/wind/resources/${id}/files`, payload));

export const detachWindFile = (id, fileId) =>
  unwrap(api.delete(`/admin/wind/resources/${id}/files/${fileId}`));

export const saveWindContent = (id, role, content, fileName) =>
  unwrap(
    api.put(`/admin/wind/resources/${id}/content/${role}`, {
      content,
      file_name: fileName,
    })
  );

export const inspectWindDictionary = (file) => {
  const form = new FormData();
  form.append("file", file);
  return unwrap(
    api.post("/admin/wind/dictionaries/inspect", form, { timeout: 0 })
  );
};

export const importWindDictionary = (resourceId, file) => {
  const form = new FormData();
  form.append("resource_id", String(resourceId));
  form.append("file", file);
  return unwrap(
    api.post("/admin/wind/dictionaries/import", form, { timeout: 0 })
  );
};

export const validateWindDictionary = (versionId) =>
  unwrap(api.post(`/admin/wind/dictionaries/${versionId}/validate`, null));

export const diffWindDictionary = (versionId) =>
  unwrap(api.get(`/admin/wind/dictionaries/${versionId}/diff`));

export const publishWindDictionary = (versionId) =>
  unwrap(api.post(`/admin/wind/dictionaries/${versionId}/publish`, null));
