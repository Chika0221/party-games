/** 集まりごとの「今の部屋」を覚えておき、終わったゲームに残った参加者と大画面を、次の部屋へ案内する。 */
import { createHash } from "node:crypto";

/** @typedef {{ game: string, room: string }} Place */
/**
 * @typedef {object} Party
 * @property {Place} current
 * @property {Place | null} previous
 * @property {string[]} rooms 登録した順の、部屋の名札
 * @property {number} seen 最後に登録した時刻
 */

/** 部屋コードの形。party-kit と oogiri-live の決まりと同じ。 */
const ROOM = /^[ACDEFGHJKMNPQRTUVWXY34679]{4}$/;
/** 司会者のブラウザが作る印の形。 */
const KEY = /^[\w-]{32}$/;

/** @param {Place} place */
const labelOf = ({ game, room }) => `${game}/${room}`;
/** @param {Place} place */
const copy = ({ game, room }) => ({ game, room });

export class Parties {
  /** 印のハッシュ → 集まり。登録した順に並ぶ。印そのものは持たない。 @type {Map<string, Party>} */
  #parties = new Map();
  /** 部屋の名札 → 集まりと、登録したときのゲームの起動 id。 @type {Map<string, { owner: string, run: string }>} */
  #rooms = new Map();

  /** @param {{ ttlMs?: number, maxParties?: number, maxRooms?: number, now?: () => number }} [options]
   *   ttlMs は最後の登録から忘れるまで。maxRooms は1つの集まりが覚えておく部屋の数 */
  constructor({ ttlMs = 12 * 60 * 60_000, maxParties = 500, maxRooms = 50, now = Date.now } = {}) {
    this.ttlMs = ttlMs;
    this.maxParties = maxParties;
    this.maxRooms = maxRooms;
    this.now = now;
  }

  /**
   * 作った部屋を、その集まりの今の部屋にする。ほかの集まりの部屋は奪えない。
   * @param {unknown} key @param {Place} place @param {string} run ゲームの起動ごとの id
   * @returns {{ status: "ok", previous: Place | null } | { status: "invalid" | "taken" }}
   */
  register(key, place, run) {
    if (typeof key !== "string" || !KEY.test(key) || !ROOM.test(place.room)) return { status: "invalid" };
    this.#sweep();
    const owner = createHash("sha256").update(key).digest("base64url");
    const label = labelOf(place);
    const known = this.#rooms.get(label);
    if (known && known.owner !== owner) return { status: "taken" };
    const party = this.#parties.get(owner);
    // 返事が届かずに送り直されたもの。古い部屋へ戻さない。
    if (known && party) return { status: "ok", previous: party.previous };

    const previous = party ? party.current : null;
    const rooms = [...(party?.rooms ?? []), label];
    while (rooms.length > this.maxRooms) this.#rooms.delete(/** @type {string} */ (rooms.shift()));
    this.#rooms.set(label, { owner, run });
    this.#parties.delete(owner);
    this.#parties.set(owner, { current: copy(place), previous, rooms, seen: this.now() });
    while (this.#parties.size > this.maxParties) this.#forget(/** @type {string} */ (this.#parties.keys().next().value));
    return { status: "ok", previous };
  }

  /** その部屋の集まりの、今の部屋。知らない部屋なら null。 @param {Place} place */
  find(place) {
    this.#sweep();
    const known = this.#rooms.get(labelOf(place));
    const party = known && this.#parties.get(known.owner);
    if (!party) return null;
    const isCurrent = labelOf(party.current) === labelOf(place);
    return { run: known.run, next: isCurrent ? null : copy(party.current) };
  }

  /** @param {string} owner */
  #forget(owner) {
    for (const label of this.#parties.get(owner)?.rooms ?? []) this.#rooms.delete(label);
    this.#parties.delete(owner);
  }

  #sweep() {
    for (const [owner, { seen }] of this.#parties) {
      if (this.now() - seen < this.ttlMs) return;
      this.#forget(owner);
    }
  }
}
