/** A small injected transport keeps web/admin credentials separate. */
export function createResearchApi({ base, getToken, onUnauthorized }) {
  async function request(path, { method = "GET", body, signal, key, blob = false } = {}) {
    const headers = { Authorization: `Bearer ${getToken() || ""}` };
    const form = body instanceof FormData;
    if (body && !form) headers["Content-Type"] = "application/json";
    if (key) headers["Idempotency-Key"] = key;
    const response = await fetch(`${base}${path}`, { method, headers, signal, body: body ? form ? body : JSON.stringify(body) : undefined });
    if (response.status === 401) onUnauthorized?.();
    if (response.ok && blob) return response.blob();
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.code) throw new Error(data.message || "请求失败，请稍后重试");
    return data.data;
  }
  return {
    tools: () => request("/tools"),
    list: (filters, signal) => request(`/tasks?${new URLSearchParams(Object.entries(filters).filter(([, v]) => v !== "" && v != null))}`, { signal }),
    detail: (id, signal) => request(`/tasks/${id}`, { signal }),
    create: (form, key) => request("/tasks", { method: "POST", body: form, key }),
    retry: (id) => request(`/tasks/${id}/retry`, { method: "POST" }),
    cancel: (id) => request(`/tasks/${id}/cancel`, { method: "POST" }),
    remove: (id) => request(`/tasks/${id}`, { method: "DELETE" }),
    save: (id, section, version, text, extra = {}) => request(`/tasks/${id}/${section}`, { method: "PUT", body: { version, text, ...extra } }),
    resume: (id, version) => request(`/tasks/${id}/continue`, { method: "POST", body: { version } }),
    replan: (id, version) => request(`/tasks/${id}/replan`, { method: "POST", body: { version } }),
    export: (id, version, format) => request(`/tasks/${id}/exports`, { method: "POST", body: { version, format } }),
    contribution: (id, version) => request(`/tasks/${id}/contribution`, { method: "POST", body: { version } }),
    attach: (id, version, paper_version) => request(`/tasks/${id}/paper-attachment`, { method: "POST", body: { version, paper_version } }),
    adopt: (id, version, paper_version) => request(`/tasks/${id}/paper-result`, { method: "POST", body: { version, paper_version } }),
    paperAttachments: (paperId) => request(`/papers/${encodeURIComponent(paperId)}/attachments`),
    /**
     * 论文当前版本号。批量采用必须实时取：每采用一次版本 +1，
     * 复用列表快照会被后端以「生成期间已修改」拒绝。
     * base 形如 `/api/admin/research`，这里退回到 `/api/admin/papers/{id}`。
     */
    paperVersion: async (paperId) => {
      const root = base.replace(/\/research$/, "");
      const response = await fetch(`${root}/papers/${encodeURIComponent(paperId)}`, {
        headers: { Authorization: `Bearer ${getToken() || ""}` },
      });
      if (response.status === 401) onUnauthorized?.();
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.code) throw new Error(payload.message || "读取论文版本失败");
      return payload.data?.version ?? payload.data?.paperVersion;
    },
    async downloadPaperAttachment(paperId, id) {
      const file = await request(`/papers/${encodeURIComponent(paperId)}/attachments/${id}`, { blob: true });
      const url = URL.createObjectURL(file);
      const link = document.createElement("a"); link.href = url; link.download = "research-report.zip"; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    blob: (id, asset, signal) => request(`/tasks/${id}/assets/${asset}`, { signal, blob: true }),
    async download(id, asset) {
      const file = await request(`/tasks/${id}/exports/${asset.id}`, { blob: true });
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = asset.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  };
}
