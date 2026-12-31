/** ハブに載せるゲームの一覧。games/<名前>/package.json の "hub" を読む。 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/**
 * @typedef {object} Game
 * @property {string} name フォルダ名。URL の /<名前> になる
 * @property {string} dir
 * @property {string} server 起動するファイル
 * @property {string} title
 * @property {string} description
 * @property {string} kind 遊びの種類。KINDS のどれか
 * @property {string} people 人数の目安
 * @property {{ min: number, max: number }} players 絞り込みに使う人数。min は楽しめる目安、max は入れる上限
 * @property {string[]} steps 遊び方。3つまで
 * @property {string} [picture] hub.svg の中身。なければ題名を絵の代わりに出す
 * @property {string} [note] 始める前に知っておくこと
 * @property {{ label: string, path: string }[]} links 一覧に出す入口。先頭を主にする
 */

/** 遊びの種類。一覧と絞り込みのボタンは、この順に並ぶ。 */
export const KINDS = ["だまし合い・推理", "クイズ・予想", "読み合い", "ひらめき・大喜利", "連打・早わざ"];
const STEPS_MAX = 3;

const NAME = /^[a-z][a-z0-9-]*$/;

/** "hub" がないゲームは載せない。書き間違いは、公開してから気づかないように起動時に止める。
 * @param {string} gamesDir
 * @returns {Game[]} */
export function loadGames(gamesDir) {
  const games = [];
  for (const name of readdirSync(gamesDir).sort()) {
    const dir = join(gamesDir, name);
    const file = join(dir, "package.json");
    if (!NAME.test(name) || !existsSync(file)) continue;
    const { hub } = JSON.parse(readFileSync(file, "utf8"));
    if (!hub) continue;
    const texts = [hub.title, hub.description, hub.people, hub.server];
    const links = Array.isArray(hub.links) ? hub.links : [];
    /** @param {{ label?: unknown, path?: unknown }} link */
    const isLink = (link) => typeof link.label === "string" && typeof link.path === "string" && link.path.startsWith("/");
    const linksOk = links.length > 0 && links.every(isLink);
    if (!linksOk || !texts.every((text) => typeof text === "string" && text)) {
      throw new Error(`games/${name}/package.json の "hub" に、title・description・people・server・links が必要です`);
    }
    if (!KINDS.includes(hub.kind)) {
      throw new Error(`games/${name}/package.json の "hub" の kind は、${KINDS.join("、")} のどれかにしてください`);
    }
    const { min, max } = hub.players ?? {};
    if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max < min) {
      throw new Error(`games/${name}/package.json の "hub" の players に、人数の min と max を整数で書いてください`);
    }
    const { steps } = hub;
    if (!Array.isArray(steps) || steps.length < 1 || steps.length > STEPS_MAX || !steps.every((step) => typeof step === "string" && step)) {
      throw new Error(`games/${name}/package.json の "hub" の steps に、遊び方を${STEPS_MAX}つまで書いてください`);
    }
    const picture = join(dir, "hub.svg");
    games.push({ ...hub, name, dir, picture: existsSync(picture) ? readFileSync(picture, "utf8") : undefined });
  }
  return games.sort((x, y) => KINDS.indexOf(x.kind) - KINDS.indexOf(y.kind));
}
