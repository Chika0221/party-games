import assert from "node:assert/strict";
import { test } from "node:test";
import { parseRooms, serializeRooms } from "party-kit/server";
import { game } from "../server/game.mjs";

const { createState, hostActions, playerActions, views } = game;
const HOST_TOKEN = "h".repeat(32);
const save = (state) => serializeRooms([{ code: "ACDE", hostToken: HOST_TOKEN, lastActivity: 1, state }], game);
const restore = (state) => parseRooms(save(state), game)[0].state;

function setup() {
  const state = createState();
  for (let i = 0; i < 6; i++) playerActions.join(state, { name: `n${i}` }, `d${i}`);
  return state;
}

test("どの場面で保存しても、続きから最後まで遊べる", () => {
  let state = restore(setup());
  hostActions.start(state, { topic: "夏といえば？" });
  playerActions.answer(state, { roundId: 1, panel: 6 }, "d0");
  state = restore(state);
  assert.equal(views.player(state, "d0").me.pick, 6);
  playerActions.answer(state, { roundId: 1, panel: 7 }, "d1");
  for (const action of ["close", "reveal", "finish"]) {
    hostActions[action](state, {});
    const before = views.host(state, new Set());
    state = restore(state);
    assert.deepEqual(views.host(state, new Set()), before);
  }
  assert.equal(state.owners[6], 0);
  assert.ok(state.used.has("夏といえば？"));
  hostActions.restart(state, {});
  state = restore(state);
  playerActions.join(state, { name: "新しい人" }, "d9");
  assert.equal(new Set(state.players.map((p) => p.id)).size, 7);
  hostActions.start(state, { topic: "次" });
  assert.equal(state.round.id, 2);
});

test("形の違う保存は復元しない", () => {
  const broken = [
    (s) => { s.phase = "unknown"; },
    (s) => { s.phase = "answering"; },
    (s) => { s.owners.pop(); },
    (s) => { s.owners[0] = 9; },
    (s) => { s.players[0].team = 3; },
    (s) => { delete s.players[0].deviceId; },
    (s) => { s.teamCount = 9; },
    (s) => { s.used = []; },
  ];
  for (const change of broken) {
    const state = setup();
    change(state);
    assert.throws(() => restore(state), change.toString());
  }
});
