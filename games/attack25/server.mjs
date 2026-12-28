import { join } from "node:path";
import { startServer } from "party-kit/server";
import { MediaStore } from "./server/media.mjs";
import { createRoomGame } from "./server/room.mjs";

const root = import.meta.dirname;
const media = new MediaStore({ basePath: process.env.BASE_PATH });
await startServer({
  root,
  game: createRoomGame({ media }),
  dataDir: join(root, "data"),
  handleRequest: (req, res, rooms) => media.handle(req, res, rooms),
});
