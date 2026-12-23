// 全ルームの置き場所。数の上限と、放置されたルームの掃除を受け持つ。

import { connectionIds, createRoom, type Room } from './room.ts'

export const MAX_ROOMS = 100
/** 誰も接続していないルームを残しておく時間 */
export const EMPTY_ROOM_TTL_MS = 30 * 60 * 1000
/** 画面が開いたままでも、出入りや操作がなければ片付けるまでの時間 */
export const IDLE_ROOM_TTL_MS = 6 * 60 * 60 * 1000

export class RoomStore {
  #rooms = new Map<string, Room>()
  #maxRooms: number

  constructor(maxRooms = MAX_ROOMS) {
    this.#maxRooms = maxRooms
  }

  get size(): number {
    return this.#rooms.size
  }

  get(code: string): Room | undefined {
    return this.#rooms.get(code)
  }

  /** 上限に達していれば null を返す */
  create(input: { newCode: () => string; hostToken: string; now: number }): Room | null {
    if (this.#rooms.size >= this.#maxRooms) return null
    let code = input.newCode()
    while (this.#rooms.has(code)) code = input.newCode()
    const room = createRoom({ code, hostToken: input.hostToken, now: input.now })
    this.#rooms.set(code, room)
    return room
  }

  /** 放置されたルームを取り除き、取り除いたルームを返す */
  sweep(now: number): Room[] {
    const removed: Room[] = []
    for (const room of this.#rooms.values()) {
      const ttl = connectionIds(room).length === 0 ? EMPTY_ROOM_TTL_MS : IDLE_ROOM_TTL_MS
      if (now - room.lastActiveAt >= ttl) {
        this.#rooms.delete(room.code)
        removed.push(room)
      }
    }
    return removed
  }
}
