/** 全部のゲームを1つのポートで動かす。先に npm run hub:build が必要。 */
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import { loadGames } from "./games.mjs";
import { createHub } from "./server.mjs";
import { Supervisor } from "./supervisor.mjs";

/** @param {string} name @param {number} initial @param {number} min */
function readNumber(name, initial, min) {
  const text = process.env[name];
  if (!text) return initial;
  const value = Number(text);
  if (!Number.isFinite(value) || value < min) throw new Error(`${name} は ${min} 以上の数にしてください: ${text}`);
  return value;
}

const port = readNumber("PORT", 3000, 0);
const supervisor = new Supervisor({
  maxGames: readNumber("HUB_MAX_GAMES", 1, 1),
  graceMs: readNumber("HUB_GRACE_MINUTES", 3, 0) * 60_000,
  idleMs: readNumber("HUB_IDLE_MINUTES", 30, 0) * 60_000,
});
const server = createHub({ games: loadGames(join(import.meta.dirname, "../games")), supervisor });

let stopping = false;
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    server.close();
    await supervisor.close();
    process.exit(0);
  });
}

server
  .once("error", (error) => {
    console.error(error);
    process.exit(1);
  })
  .listen(port, "0.0.0.0", () => {
    console.log(`> このパソコン: http://localhost:${port}`);
    for (const net of Object.values(networkInterfaces()).flat()) {
      if (net?.family === "IPv4" && !net.internal) console.log(`> 同じ Wi-Fi から: http://${net.address}:${port}`);
    }
  });
