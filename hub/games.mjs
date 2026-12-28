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
 * @property {string} people 人数の目安
 * @property {string} [note] 始める前に知っておくこと
 * @property {{ label: string, path: string }[]} links 一覧に出す入口。先頭を主にする
 */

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
    games.push({ ...hub, name, dir });
  }
  return games;
}
