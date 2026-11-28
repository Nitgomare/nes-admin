import { useEffect, useRef } from "react";
import { readListMemory, saveListMemory } from "./listMemory.js";

export function useListScroll(key, ready, selector) {
  const restored = useRef(false);
  useEffect(() => {
    if (!ready || restored.current) return;
    const target = selector ? document.querySelector(selector) : window;
    const { top = 0 } = readListMemory(sessionStorage, key, { page: 1, top: 0 });
    const frame = requestAnimationFrame(() => { restored.current = true; target?.scrollTo({ top, behavior: "instant" }); });
    return () => cancelAnimationFrame(frame);
  }, [ready, key, selector]);
  useEffect(() => {
    const target = selector ? document.querySelector(selector) : window;
    const save = () => {
      if (restored.current) saveListMemory(sessionStorage, key, { top: target === window ? window.scrollY : target?.scrollTop || 0 });
    };
    target?.addEventListener("scroll", save, { passive: true });
    return () => { save(); target?.removeEventListener("scroll", save); };
  }, [key, selector]);
}
