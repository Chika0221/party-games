import { createSound } from "party-kit/client";

/** 大画面だけで鳴らす効果音。素材の出どころは public/audio/CREDITS.md。大きさは、素材ごとの差をならした値。 */
export const sound = createSound("shosuha", {
  /** 出題 */
  gong: { src: "/audio/question.mp3", volume: 0.7 },
  /** 残り5秒 */
  second: { src: "/audio/cursor12.mp3", volume: 0.8 },
  /** 締め切りから集計まで。場面の長さ（2.6秒）で消す */
  roll: { src: "/audio/drumroll.mp3", volume: 0.8, length: 2.6 },
  /** 1人ずつ数えるとき。続けて鳴るので小さくする */
  count: { src: "/audio/cursor6.mp3", volume: 0.45 },
  /** 脱落 */
  fall: { src: "/audio/hyun1.mp3", volume: 0.55, from: 0.14 },
  /** 全員セーフ */
  safe: { src: "/audio/correct2.mp3", volume: 0.9, from: 0.08 },
  /** 優勝 */
  win: { src: "/audio/trumpet1.mp3", volume: 0.8 },
});
export const { play } = sound;
