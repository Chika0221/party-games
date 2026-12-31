// ハブとのやりとり。単独で動かすときは、何もしない。
// 保存する名前と通信の形は、packages/party-kit/client/next.ts とそろえる。

import { useSyncExternalStore } from 'react'
import { createFollower, isPlace, type Answer, type Place } from './follow.ts'

const PARTY_KEY = 'party-games:party'
const NAME_KEY = 'party-games:name'
const TIMEOUT_MS = 4000

/** ハブでの、このゲームの名前。単独なら空 */
const GAME = import.meta.env.BASE_URL.replaceAll('/', '')

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // 保存できない環境では、次のゲームに引き継がないだけ
  }
}

/** 司会のブラウザを表す秘密の印。ハブのほかには渡さない */
function partyKey(): string {
  const saved = read(PARTY_KEY)
  if (saved && /^[\w-]{32}$/.test(saved)) return saved
  const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')
  write(PARTY_KEY, key)
  return key
}

/** 作った部屋をハブに知らせ、直前の部屋を返す。届かなくても部屋は使えるので、失敗は伝えない */
export async function registerRoom(room: string): Promise<Place | null> {
  if (!GAME) return null
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(`/_hub/party?${new URLSearchParams({ game: GAME, room })}`, {
        method: 'POST',
        headers: { 'X-Party-Key': partyKey() },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      const { previous } = (await response.json()) as { previous?: unknown }
      return isPlace(previous) ? previous : null
    } catch {
      // もう一度だけ試す
    }
  }
  return null
}

export const isSameGame = (place: Place | null): place is Place => place?.game === GAME

let waiting = false
const listeners = new Set<() => void>()
function setWaiting(next: boolean) {
  if (waiting === next) return
  waiting = next
  listeners.forEach((listener) => listener())
}
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** 司会が次のゲームを用意するのを待っている間は、その案内の文。待っていなければ null */
export const useWaitingText = () =>
  useSyncExternalStore(subscribe, () => waiting) ? '司会者が次のゲームを準備しています。この画面のままお待ちください' : null

/** 参加者か大画面を、次の部屋へ移す仕組み。単独で動かすときは null */
export function followParty(page: 'player' | 'projector', room: string) {
  if (!GAME) return null
  const follower = createFollower({
    async ask() {
      const response = await fetch(`/_hub/next?${new URLSearchParams({ game: GAME, room })}`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      if (!response.ok) throw new Error(String(response.status))
      return (await response.json()) as Answer
    },
    // 戻るボタンで終わったゲームに戻らないように、履歴を置き換える
    go: (next) => location.replace(`/${next.game}/${page}?room=${next.room}`),
    onWaiting: setWaiting,
    isHidden: () => document.hidden,
  })
  const wake = () => {
    if (!document.hidden) follower.wake()
  }
  document.addEventListener('visibilitychange', wake)
  return {
    ...follower,
    stop() {
      document.removeEventListener('visibilitychange', wake)
      follower.stop()
    },
  }
}

/** 参加したときの名前を、次のゲームのために覚えておく */
export function rememberName(name: string) {
  if (GAME) write(NAME_KEY, name)
}

/** 前のゲームで使った名前。長すぎれば上限で切る */
export const rememberedName = (max: number) => (GAME ? [...(read(NAME_KEY) ?? '')].slice(0, max).join('').trim() : '')
