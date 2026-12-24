"use client";

import { useCallback, useEffect, useState } from "react";

/** Текущее время, которое идёт. */
export function useNow(every = 1000) {
  const [now, set] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => set(Date.now()), every);
    return () => clearInterval(id);
  }, [every]);
  return now;
}

/** Размер блока. ref передаётся элементу, пока он не измерен — нули. */
export function useSize<E extends HTMLElement>() {
  const [size, set] = useState({ w: 0, h: 0 });
  const ref = useCallback((el: E | null) => {
    if (!el) return;
    const watch = new ResizeObserver(([e]) => set({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return [ref, size] as const;
}
