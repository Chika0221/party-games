"use client";

import { useSyncExternalStore } from "react";

/** ハブから動かすときの /ゲーム名。単独なら空。next.config.ts の env で決まる。 */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const noSubscribe = () => () => {};

/** 今開いているサイトの origin。サーバー側の描画では空。 */
export function useOrigin() {
  return useSyncExternalStore(noSubscribe, () => window.location.origin, () => "");
}

export const playerUrl = (origin: string, code: string) => `${origin}${BASE_PATH}/player?room=${code}`;
