import { api, unwrap } from "./client.js";

export const listReview = (params) => unwrap(api.get("/admin/review", { params }));
export const getReviewDetail = (entity, id) => unwrap(api.get(`/admin/review/${entity}/${id}`));
export const submitReview = (entity, id, action, comment) =>
  api.post(`/admin/review/${entity}/${id}`, { action, comment });
