import { join } from "node:path";
import { startServer } from "party-kit/server";
import { game } from "./server/game.mjs";

const root = import.meta.dirname;
await startServer({ root, game, dataDir: join(root, "data") });
