import { createSound } from "party-kit/client";

/** 大画面だけで鳴らす効果音。素材の出どころは public/audio/CREDITS.md。大きさは、素材ごとの差をならした値。 */
export const sound = createSound("saishou-no-kazu", {
  /** 回の予告 */
  notice: { src: "/audio/koto-glissando1.mp3", volume: 0.7 },
  /** 残り5秒 */
  hurry: { src: "/audio/cursor12.mp3", volume: 0.8 },
  /** めくった札: だれもいない */
  empty: { src: "/audio/cursor6.mp3", volume: 0.6 },
  /** めくった札: かぶり。次の札にかからないうちに消す */
  clash: { src: "/audio/drum-japanese1.mp3", volume: 0.9, length: 1.4 },
  /** めくった札: ひとりだけ */
  alone: { src: "/audio/kira1.mp3", volume: 0.75 },
  /** 勝者と、総合結果 */
  win: { src: "/audio/levelup1.mp3", volume: 0.8 },
});
export const { play } = sound;
