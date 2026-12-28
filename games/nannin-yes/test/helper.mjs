/** party-kit を通さずに、ゲームの決まりだけを動かすための道具。 */
import { game } from "../server/game.mjs";

const info = { code: "TEAM" };

export const createRoom = (options = {}) => game.createState(options);

/** id を渡すと、参加者の id をその値にそろえる。 */
export function addPlayer(room, { id, deviceId, name, generation }) {
  game.playerActions.join(room, { name, generation }, deviceId);
  if (id) room.players.at(-1).id = id;
}
export const submitAnswer = (room, deviceId, input) => game.playerActions.answer(room, input, deviceId);
export const applyHostAction = (room, { type, ...payload }) => game.hostActions[type](room, payload);

export const buildHostView = (room, connected = new Set()) => game.views.host(room, connected, info);
export const buildProjectorView = (room) => game.views.projector(room, "SCREEN", info);
export const buildPlayerView = (room, deviceId) => game.views.player(room, deviceId, info);
