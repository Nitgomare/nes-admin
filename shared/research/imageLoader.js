// Publish each image immediately; a slow request must not hide ready images.
export async function loadImages(ids, fetchImage, onReady, onError, signal, concurrency = 4) {
  let next = 0;
  async function worker() {
    while (!signal.aborted && next < ids.length) {
      const id = ids[next++];
      try {
        const blob = await fetchImage(id);
        if (!signal.aborted) onReady(id, blob);
      } catch (error) {
        if (!signal.aborted) onError(id, error);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, ids.length) }, worker));
}
