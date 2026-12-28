/** 全部のゲームを、ハブ用（URL が /<ゲーム名> で始まる形）にビルドする。単独用のビルドは変えない。 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { loadGames } from "./games.mjs";

/** @param {string[]} args @param {string} cwd @param {NodeJS.ProcessEnv} [env] */
function npm(args, cwd, env = {}) {
  const { status } = spawnSync("npm", args, { cwd, stdio: "inherit", env: { ...process.env, ...env } });
  if (status !== 0) process.exit(status ?? 1);
}

for (const { name, dir } of loadGames(join(import.meta.dirname, "../games"))) {
  console.log(`\n== ${name}`);
  // 自分の package-lock.json があるゲームは workspaces の外にあり、依存も別に入れる。
  if (existsSync(join(dir, "package-lock.json"))) npm(["ci", "--include=dev"], dir);
  npm(["run", "build"], dir, { NODE_ENV: "production", BASE_PATH: `/${name}` });
}
