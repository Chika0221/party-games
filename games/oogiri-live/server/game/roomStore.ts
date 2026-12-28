// 全部屋の置き場所。数の上限と、放置された部屋の掃除を受け持つ。

import { createRoom, type Room } from './room.ts'

export const MAX_ROOMS = 100
/** 最後の操作からこの時間がたった部屋は、画面が開いたままでも片付ける */
export const ROOM_TTL_MS = 6 * 60 * 60 * 1000

export class RoomStore {
  #rooms = new Map<string, Room>()
  #maxRooms: number

  /** rooms には、ファイルから読み込んだ部屋を渡す */
  constructor(maxRooms = MAX_ROOMS, rooms: Iterable<Room> = []) {
    this.#maxRooms = maxRooms
    for (const room of rooms) this.#rooms.set(room.code, room)
  }

  get size(): number {
    return this.#rooms.size
  }

  all(): Iterable<Room> {
    return this.#rooms.values()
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

  /** 放置された部屋を取り除き、取り除いた部屋を返す */
  sweep(now: number): Room[] {
    const removed: Room[] = []
    for (const room of this.#rooms.values()) {
      if (now - room.lastActiveAt >= ROOM_TTL_MS) {
        this.#rooms.delete(room.code)
        removed.push(room)
      }
    }
    return removed
  }
}
