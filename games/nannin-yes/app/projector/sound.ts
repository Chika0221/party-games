import { createSound } from "party-kit/client";

/** 大画面だけで鳴らす効果音。差し替えるときは public/audio の同じ名前のファイルを置き換える。 */
export const sound = createSound("nannin-yes", {
  question: { src: "/audio/question.mp3" },
  roll: { src: "/audio/drumroll.mp3" },
  rollEnd: { src: "/audio/drumroll-end.mp3" },
});
export const { play } = sound;
