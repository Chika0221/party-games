import { createSound } from "party-kit/client";

/** 大画面だけで鳴らす効果音。素材の出どころは public/audio/CREDITS.md。大きさは、素材ごとの差をならした値。 */
export const sound = createSound("mini-games", {
  /** 秒読み（3・2・1） */
  tick: { src: "/audio/cursor12.mp3", volume: 0.8 },
  /** 競技の始まり */
  start: { src: "/audio/gong-played1.mp3", volume: 0.7 },
  /** だれかが終えたとき。続けて何度も鳴るので小さくする */
  done: { src: "/audio/decision52.mp3", volume: 0.4 },
  /** 種目の結果 */
  result: { src: "/audio/correct2.mp3", volume: 0.9, from: 0.08 },
  /** 最終結果 */
  final: { src: "/audio/trumpet1.mp3", volume: 0.8 },
});
export const { play } = sound;
