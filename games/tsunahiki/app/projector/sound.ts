import { createSound } from "party-kit/client";
import type { Leg } from "@/shared/types";

/** 大画面だけで鳴らす効果音。素材の出どころは public/audio/CREDITS.md。大きさは、素材ごとの差をならした値。 */
export const sound = createSound("tsunahiki", {
  /** 掛け声の「オー」 */
  tap: { src: "/audio/drum-japanese-kaka1.mp3", volume: 0.6 },
  /** 秒読みと、掛け声の「エス！」 */
  taiko: { src: "/audio/drum-japanese1.mp3", volume: 1, length: 0.9 },
  /** 1本の始まりと終わり */
  whistle: { src: "/audio/police-whistle1.mp3", volume: 0.4 },
  /** ふんばれ */
  trill: { src: "/audio/police-whistle2.mp3", volume: 0.35 },
  /** 1本取ったとき。終わりの笛と重ねない */
  win: { src: "/audio/levelup1.mp3", volume: 0.8, delay: 0.4 },
  /** 優勝 */
  champion: { src: "/audio/trumpet1.mp3", volume: 0.8, delay: 0.4 },
});
export type Hit = { at: number; kind: "tap" | "taiko" | "whistle" | "trill" };

/** 1本の間に鳴らす音の予定。 */
export function hitsOf({ beats, braces, duration }: Leg): Hit[] {
  return [
    ...[-3000, -2000, -1000].map((at) => ({ at, kind: "taiko" as const })),
    { at: 0, kind: "whistle" },
    // 「オー」で軽く、「エス！」で強く。
    ...beats.flatMap((at) => [{ at: at - 600, kind: "tap" as const }, { at, kind: "taiko" as const }]),
    ...braces.map((at) => ({ at, kind: "trill" as const })),
    { at: duration, kind: "whistle" },
  ];
}
