"use client";

import { useSyncExternalStore } from "react";

const noSubscribe = () => () => {};

/** 今開いているサイトの origin。サーバー側の描画では空。 */
export function useOrigin() {
  return useSyncExternalStore(noSubscribe, () => window.location.origin, () => "");
}

const REDUCED = "(prefers-reduced-motion: reduce)";

export function useReducedMotion() {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia(REDUCED);
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
    () => window.matchMedia(REDUCED).matches,
    () => false,
  );
}

export const playerUrl = (origin: string, code: string) => 
  `${origin}${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/player?room=${code}`;
