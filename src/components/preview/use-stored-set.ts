"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

/**
 * A set of ids kept in localStorage, for PREVIEW-ONLY interactions
 * (Community Hub bookmarks, My World wishlist). Nothing is sent to the
 * server. Keys are namespaced under "tripsync:preview:".
 */
const EVENT = "tripsync:preview-storage";

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function parse(raw: string | null, fallback: readonly string[]): string[] {
  if (raw === null) return [...fallback];
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 100) : [...fallback];
  } catch {
    return [...fallback];
  }
}

export function useStoredSet(name: string, initial: readonly string[] = []) {
  const key = `tripsync:preview:${name}`;
  const subscribe = useCallback((notify: () => void) => {
    window.addEventListener("storage", notify);
    window.addEventListener(EVENT, notify);
    return () => {
      window.removeEventListener("storage", notify);
      window.removeEventListener(EVENT, notify);
    };
  }, []);
  const raw = useSyncExternalStore(subscribe, () => read(key), () => null);
  const ids = useMemo(() => parse(raw, initial), [raw, initial]);
  const set = useMemo(() => new Set(ids), [ids]);

  const write = useCallback(
    (next: string[]) => {
      try {
        window.localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Storage may be unavailable (private mode); the preview still works for this view.
      }
      window.dispatchEvent(new Event(EVENT));
    },
    [key],
  );

  const toggle = useCallback((id: string) => write(set.has(id) ? ids.filter((x) => x !== id) : [...ids, id]), [ids, set, write]);
  const reset = useCallback(() => write([...initial]), [initial, write]);

  return { ids, has: (id: string) => set.has(id), toggle, reset };
}
