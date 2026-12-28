// 画面の URL。ほかのゲームと同じく /admin・/projector・/player で、部屋コードは ?room= に入れる。
// base はハブから動かすときの /ゲーム名/。単独なら /

import { normalizeRoomCode } from '../../../shared/rules.ts'

export type PageName = 'admin' | 'projector' | 'player'

export interface RoomPage {
  page: PageName
  /** 正しい形の部屋コード。なければ null */
  code: string | null
  /** URL に入っていた部屋コード。案内に出すために使う */
  given: string
}

const isPageName = (value: string): value is PageName => value === 'admin' || value === 'projector' || value === 'player'

export const pageUrl = (base: string, page: PageName, code: string) => `${base}${page}?room=${encodeURIComponent(code)}`

/** 知らない URL なら null を返す */
export function parseRoute(base: string, location: { pathname: string; search: string }): RoomPage | 'top' | null {
  // ハブのトップは、末尾の / がなくても開ける
  if (`${location.pathname}/` === base) return 'top'
  if (!location.pathname.startsWith(base)) return null
  const name = location.pathname.slice(base.length).replace(/\/$/, '')
  if (name === '') return 'top'
  if (!isPageName(name)) return null
  const given = new URLSearchParams(location.search).get('room')?.trim() ?? ''
  return { page: name, code: normalizeRoomCode(given), given: given.slice(0, 20) }
}
