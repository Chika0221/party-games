import { createSound } from "party-kit/client";

/** 大画面だけで鳴らす効果音。素材の出どころは public/audio/CREDITS.md。大きさは、素材ごとの差をならした値。 */
export const sound = createSound("suuchi-ate", {
  /** 出題と、みんなの予想 */
  question: { src: "/audio/question.mp3", volume: 0.7 },
  /** 針が動く間。続けて鳴るので小さくする */
  tick: { src: "/audio/cursor6.mp3", volume: 0.45 },
  /** 正解の発表 */
  answer: { src: "/audio/correct1.mp3", volume: 0.7 },
});
export const { play } = sound;
