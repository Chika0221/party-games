import { createSound } from "party-kit/client";

/** 大画面だけで鳴らす効果音。素材の出どころは public/audio/CREDITS.md。大きさは、素材ごとの差をならした値。 */
export const sound = createSound("word-wolf", {
  /** 投票の始まり */
  vote: { src: "/audio/broadcasting-start1.mp3", volume: 1 },
  /** 逆転の回答 */
  guess: { src: "/audio/flash1.mp3", volume: 1.1 },
  /** 結果 */
  result: { src: "/audio/wolf-howling1.mp3", volume: 0.8 },
  /** 残り5秒 */
  tick: { src: "/audio/cursor12.mp3", volume: 0.8 },
});
export const { play } = sound;
export type SoundName = Parameters<typeof play>[0];
