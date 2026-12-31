import { createSound } from "party-kit/client";

/** 大画面だけで鳴らす効果音。素材の出どころは public/audio/CREDITS.md。大きさは、素材ごとの差をならした値。 */
export const sound = createSound("nise-gaka", {
  /** お絵描きの始まり */
  draw: { src: "/audio/sceneswitch1.mp3", volume: 1 },
  /** 話し合いの始まり */
  talk: { src: "/audio/decision28.mp3", volume: 1.2 },
  /** 投票の始まり */
  vote: { src: "/audio/broadcasting-start1.mp3", volume: 1 },
  /** 逆転の回答 */
  guess: { src: "/audio/flash1.mp3", volume: 1.1 },
  /** お披露目の幕開け。1筆目（1.2秒後）が始まるころに消す */
  curtain: { src: "/audio/buzzer-opening1.mp3", volume: 1, length: 1.3 },
  /** 1筆ずつの再生 */
  brush: { src: "/audio/cursor6.mp3", volume: 0.6 },
  /** ニセ画家の筆が光る前。光る（1.3秒後）ところで消す */
  drum: { src: "/audio/drumroll.mp3", volume: 0.8, length: 1.3 },
  /** ニセ画家のお披露目と、結果 */
  unveil: { src: "/audio/jean1.mp3", volume: 0.9 },
  /** 残り5秒 */
  tick: { src: "/audio/cursor12.mp3", volume: 0.8 },
});
export const { play } = sound;
export type SoundName = Parameters<typeof play>[0];
