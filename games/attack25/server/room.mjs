/** ゲームを party-kit の形に合わせる。部屋・認証・再接続・配信は party-kit が受け持つ。 */
import { GameError } from "party-kit/server";
import { uploadId } from "../shared/media.mjs";
import { Game } from "./game.mjs";

const MEDIA_STATUSES = ["loading", "ready", "blocked", "error"];

/** @typedef {{ id: number, soundAt: number, seq: number, status: import("../shared/types").MediaStatus }} BoardEntry */
/**
 * @typedef {object} State
 * @property {Game} game
 * @property {Map<string, BoardEntry>} boards 開いている大画面。connectionId → 状態。保存しない
 * @property {number} boardCount
 * @property {number} soundCount
 */
/** @typedef {{ success: boolean, message?: string }} Result */

/** 断られたら、理由を画面に返す @param {Result} result */
function must(result) {
  if (!result.success) throw new GameError(result.message ?? "操作できませんでした。");
}

/** 音が重ならないよう、最後に「音を有効にする」を押した1画面だけが音を出す @param {State} state */
function soundBoard({ boards }) {
  const [id, entry] = [...boards].sort(([, a], [, b]) => b.soundAt - a.soundAt)[0] ?? [];
  return id && entry?.soundAt ? id : null;
}

/**
 * 素材はサーバー全体で1か所のメモリに置くので、部屋は同時に1つだけにする。
 * @param {{ media: import("./media.mjs").MediaStore, now?: () => number, flipIntervalMs?: number }} options
 */
export function createRoomGame({ media, now, flipIntervalMs }) {
  const newGame = () => new Game({ now, flipIntervalMs, assetKind: (id) => media.kind(id) });
  /** @param {Game} game @returns {State} */
  const toState = (game) => ({ game, boards: new Map(), boardCount: 0, soundCount: 0 });

  /** ゲームの操作を、そのまま司会者の操作にする @param {(game: Game, payload: unknown) => Result} task */
  const host = (task) => (/** @type {State} */ { game }, /** @type {unknown} */ payload) => must(task(game, payload));

  return {
    maxRooms: 1,
    createState: () => toState(newGame()),

    hostActions: {
      resetPlayers: host((game) => game.resetPlayers()),
      resetBuzzer: host((game) => game.resetBuzzer()),
      nextQuestion: host((game) => game.nextQuestion()),
      correctAnswer({ game }, _payload, { notify }) {
        must(game.judgeCorrect());
        notify("correctAnswer", { name: game.buzzed?.name, color: game.buzzed?.color });
      },
      wrongAnswer({ game }, _payload, { notify }) {
        must(game.judgeWrong());
        notify("wrongAnswer");
      },
      updateQuestion: host((game, payload) => game.updateQuestion(payload)),

      playMedia(state) {
        if (state.game.stage.format === "music" && !soundBoard(state)) {
          throw new GameError("音を出す大画面がありません。大画面で「音を有効にする」を押してください。");
        }
        must(state.game.playMedia());
      },
      pauseMedia: host((game) => game.pauseMedia()),
      seekMedia: host((game, payload) => game.seekMedia(payload)),
      revealAll: host((game) => game.revealAll()),
      setRevealSeconds: host((game, payload) => game.setRevealSeconds(payload)),
      deleteAsset({ game }, { id }) {
        if (typeof id !== "string") throw new GameError("素材の指定が正しくありません。");
        if (game.stage.ref !== null && uploadId(game.stage.ref) === id) {
          throw new GameError("出題中の素材は削除できません。先に問題をクリアしてください。");
        }
        if (!media.delete(id)) throw new GameError("素材は既に削除されています。");
      },

      placePanel: host((game, payload) => game.placePanel(payload)),
      erasePanel: host((game, payload) => game.erasePanel(payload)),
      resetBoard: host((game) => game.resetBoard()),
      undo: host((game) => game.undo()),
      startAttackChance({ game }, _payload, { notify }) {
        must(game.startAttackChance());
        notify("attackChance");
      },
      cancelAttackChance: host((game) => game.cancelAttackChance()),
    },

    playerActions: {
      join: ({ game }, payload, deviceId) => must(game.join(deviceId, payload)),
      leave: ({ game }, _payload, deviceId) => must(game.leave(deviceId)),
      buzz: ({ game }, _payload, deviceId) => must(game.buzz(deviceId)),
    },

    projectorActions: {
      /** この画面を、音を出す担当にする */
      enableSound(state, _payload, connectionId) {
        const entry = state.boards.get(connectionId);
        if (entry) entry.soundAt = ++state.soundCount;
      },
      mediaStatus({ game, boards }, { seq, status, duration }, connectionId) {
        const entry = boards.get(connectionId);
        if (!entry || seq !== game.stage.seq || !MEDIA_STATUSES.includes(status)) {
          throw new GameError("素材の状態が正しくありません。");
        }
        entry.seq = seq;
        entry.status = status;
        game.stage.setDuration(duration);
      },
    },

    onConnectionChange(state, { role, id, connected }) {
      if (role === "player") state.game.setConnected(id, connected);
      else if (connected) state.boards.set(id, { id: ++state.boardCount, soundAt: 0, seq: -1, status: "loading" });
      else state.boards.delete(id);
    },

    timers: {
      flip: {
        at: ({ game }) => (game.pendingFlips.length > 0 ? game.flipAt : null),
        run: ({ game }) => void game.flipNext(),
      },
      media: {
        at: ({ game }) => game.stage.tickAt,
        run: ({ game }) => game.stage.tick(),
      },
    },

    views: {
      host(state) {
        const sound = soundBoard(state);
        return {
          ...state.game.view("host"),
          boards: [...state.boards].map(([connectionId, { id, seq, status }]) => ({
            id,
            sound: connectionId === sound,
            status: seq === state.game.stage.seq ? status : "loading",
          })),
          assets: media.list(),
        };
      },
      projector(state, connectionId) {
        const sound = soundBoard(state);
        return { ...state.game.view("projector"), sound: sound && (sound === connectionId ? "self" : "other") };
      },
      player: ({ game }, deviceId) => ({ ...game.view("player"), me: game.seatOf(deviceId) }),
    },

    // 素材は保存しない。消えた素材を使う問題は、司会者の画面で登録し直しを案内する。
    onClose: () => media.clear(),
    saveState: ({ game }) => game.save(),
    restoreState(saved) {
      const game = newGame();
      game.restore(saved);
      return toState(game);
    },
  };
}
