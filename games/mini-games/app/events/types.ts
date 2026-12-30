import type { ComponentType } from "react";
import type { EventId, Hsl, Problems, Records } from "@/shared/types";

export type PlayProps<K extends EventId> = {
  problem: Problems[K];
  /** 読み込み直す前の途中経過。なければ null。 */
  saved: unknown;
  save: (data: object) => void;
  /** 記録を1回だけ送る。測れなかったら null。 */
  finish: (record: Records[K] | null) => void;
  /** 時間切れの時刻（now() の値）。 */
  endAt: number;
};

/** 画面側の種目。1種目1ファイルで、これを書き出す。 */
export type EventScreen<K extends EventId> = {
  title: string;
  /** 「濃さ合わせ」のときの名前と説明。 */
  shade?: { title: string; steps: string[] };
  steps: string[];
  /** 地の色。文字は紺なので、明るい色にする。 */
  tone: string;
  /** 印の形。24×24 の中に描く。 */
  mark: string;
  /** 残り時間が答えの手がかりになる種目では隠す。 */
  hideClock?: boolean;
  /** 説明と、競技中の大画面で動く絵。240×160。 */
  Picture: ComponentType;
  Play: ComponentType<PlayProps<K>>;
  /** 記録を見比べる小さな図。 */
  Meter: ComponentType<{ record: Records[K]; answer: Hsl | null }>;
  /** 全員の分布の横軸。範囲の外は両端に入れる。 */
  axis: { min: number; max: number; bins: number; ticks: [number, string][] };
};
