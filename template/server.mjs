import next from "next";
import { startServer } from "party-kit/server";
import { game } from "./server/game.mjs";

await startServer({ next, game });
