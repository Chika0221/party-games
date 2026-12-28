"use client";

import { useSyncExternalStore } from "react";

const noSubscribe = () => () => {};

/** 今開いているサイトの origin。サーバー側の描画では空。 */
export function useOrigin() {
  return useSyncExternalStore(noSubscribe, () => window.location.origin, () => "");
}

export const playerUrl = (origin: string, code: string) => `${origin}/player?room=${code}`;
