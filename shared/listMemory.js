export function readListMemory(storage, key, defaults) {
  try {
    const saved = JSON.parse(storage.getItem(key));
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return { ...defaults };
    const result = { ...defaults, ...saved };
    result.page = Number.isSafeInteger(result.page) && result.page > 0 ? result.page : 1;
    return result;
  } catch { return { ...defaults }; }
}

export function saveListMemory(storage, key, value) {
  try { storage.setItem(key, JSON.stringify(value)); } catch { /* Private browsing may disable storage. */ }
}
