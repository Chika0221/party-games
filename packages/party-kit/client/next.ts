/** ハブとのやりとり。単独で動かすときは BASE_PATH が空なので、何もしない。 */
import { useSyncExternalStore } from "react";
import { BASE_PATH } from "./browser";
import { createFollower, isPlace, type Answer, type Place } from "./follow.mjs";
import { readStorage, writeStorage } from "./storage";

/** 全ゲームで同じ値を使うので、ゲーム名では始めない。oogiri-live とも同じ名前にする。 */
const PARTY_KEY = "party-games:party";
const NAME_KEY = "party-games:name";
const TIMEOUT_MS = 4000;

const GAME = BASE_PATH.slice(1);

/** 司会者のブラウザを表す秘密の印。ハブのほかには渡さない。 */
function partyKey() {
  const saved = readStorage(PARTY_KEY);
  if (saved && /^[\w-]{32}$/.test(saved)) return saved;
  const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
  writeStorage(PARTY_KEY, key);
  return key;
}

/** 作った部屋をハブに知らせる。届かなくても部屋は使えるので、失敗は伝えない。 @returns 直前の部屋 */
export async function registerRoom(room: string): Promise<Place | null> {
  if (!GAME) return null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(`/_hub/party?${new URLSearchParams({ game: GAME, room })}`, {
        method: "POST",
        headers: { "X-Party-Key": partyKey() },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const { previous } = await response.json();
      return isPlace(previous) ? previous : null;
    } catch {
      // もう一度だけ試す。
    }
  }
  return null;
}

/** 直前の部屋が、このゲームのものか。 */
export const isSameGame = (place: Place | null): place is Place => place?.game === GAME;

let waiting = false;
const listeners = new Set<() => void>();
function setWaiting(next: boolean) {
  if (waiting === next) return;
  waiting = next;
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** 司会者が次のゲームを用意するのを待っている間は、その案内の文。待っていなければ null。 */
export const useWaitingText = () =>
  useSyncExternalStore(subscribe, () => waiting) ? "司会者が次のゲームを準備しています。この画面のままお待ちください" : null;

/** 参加者か大画面を、次の部屋へ移す仕組み。単独で動かすときは null。 */
export function followParty(role: "player" | "projector", room: string) {
  if (!GAME || !room) return null;
  const follower = createFollower({
    async ask(): Promise<Answer> {
      const response = await fetch(`/_hub/next?${new URLSearchParams({ game: GAME, room })}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(String(response.status));
      return response.json();
    },
    // 戻るボタンで終わったゲームに戻らないように、履歴を置き換える。
    go: (next) => window.location.replace(`/${next.game}/${role}?room=${next.room}`),
    onWaiting: setWaiting,
    isHidden: () => document.hidden,
  });
  const wake = () => {
    if (!document.hidden) follower.wake();
  };
  document.addEventListener("visibilitychange", wake);
  return {
    ...follower,
    stop() {
      document.removeEventListener("visibilitychange", wake);
      follower.stop();
    },
  };
}

/** 参加したときの名前を、次のゲームのために覚えておく。 */
export function rememberName(name: string) {
  if (GAME) writeStorage(NAME_KEY, name.trim());
}

/** 前のゲームで使った名前。入力欄の初めの値にする。長すぎれば、このゲームの上限で切る。 */
export const rememberedName = (max: number) =>
  GAME ? [...(readStorage(NAME_KEY) ?? "")].slice(0, max).join("").trim() : "";
