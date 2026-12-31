import { createSound } from "party-kit/client";

/** 大画面だけで鳴らす効果音。素材の出どころは public/audio/CREDITS.md。大きさは、素材ごとの差をならした値。 */
export const sound = createSound("usotsuki-jisho", {
  /** 紙をめくる */
  page: { src: "/audio/page1.mp3", volume: 1.5, from: 0.13 },
  /** お題の言葉 */
  word: { src: "/audio/decision34.mp3", volume: 1.2, delay: 0.3 },
  /** うその説明の正体。素材が小さいので上げる */
  lie: { src: "/audio/incorrect2.mp3", volume: 2, from: 0.16, delay: 0.3 },
  /** 本物の説明の正体 */
  real: { src: "/audio/correct3.mp3", volume: 1, from: 0.1, delay: 0.3 },
});

/** 紙をめくってから、その場面の音を鳴らす。 */
export function play(name: "word" | "lie" | "real") {
  sound.play("page");
  sound.play(name);
}
