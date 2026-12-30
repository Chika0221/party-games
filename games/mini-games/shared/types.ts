export type Phase = "lobby" | "intro" | "countdown" | "play" | "result" | "standings" | "final";
/** 種目の印。server/events と app/events のファイル名と同じ。 */
export type EventId = "pittari" | "hansha" | "iro" | "suuji" | "kioku" | "renda";
export type Hsl = { h: number; s: number; l: number };

/** 種目ごとの問題。全員に同じものが、競技が始まってから届く。 */
export type Problems = {
  pittari: { goalMs: number; visibleMs: number };
  hansha: { delays: number[]; fastestMs: number; slowestMs: number };
  iro: { shade: boolean; target: Hsl; start: Hsl };
  suuji: { numbers: number[]; penaltyMs: number };
  kioku: { leadMs: number; stepMs: number; sequences: number[][] };
  renda: { durationMs: number; perSecond: number };
};
/** 種目ごとの記録。端末から1回だけ送る。 */
export type Records = {
  pittari: { ms: number };
  /** フライングは -1。 */
  hansha: { tries: number[] };
  iro: Hsl;
  suuji: { ms: number; reached: number; misses: number };
  kioku: { length: number; ms: number; misses: number };
  renda: { count: number };
};
export type AnyRecord = Records[EventId];

/** 今の種目。number は何種目めか。 */
export type EventInfo = { id: EventId; shade: boolean; number: number; total: number; double: boolean };

/** 全員に見せてよい情報。 */
export type PublicView = {
  phase: Phase;
  playerCount: number;
  shade: boolean;
  event: EventInfo | null;
  round: null | { id: number; entrantCount: number; doneCount: number };
  readyCount: number;
  /** カウントか競技の残り時間。受け取った時点から数える。 */
  leftMs: number | null;
};

export type ResultRow = { id: string; name: string; rank: number; text: string; plot: number; points: number; record: AnyRecord };
export type Result = {
  /** 上位10人。 */
  rows: ResultRow[];
  recordCount: number;
  absentCount: number;
  /** 記録のある全員の、分布を描くための数。 */
  plots: number[];
  award: null | { title: string; text: string; name: string };
  /** 色合わせの見本。ほかの種目では null。 */
  answer: Hsl | null;
};
export type Ranked = { id: string; name: string; rank: number; total: number; gained: number };

export type HostPlayer = { id: string; name: string; online: boolean; ready: boolean; done: boolean; waiting: boolean };
export type Me = {
  name: string;
  ready: boolean;
  /** 今の競技に出ているか。途中参加なら false。 */
  entrant: boolean;
  done: boolean;
  recordText: string | null;
  result: null | {
    /** この種目に出ていたか。 */
    took: boolean;
    rank: number | null;
    text: string | null;
    points: number;
    of: number;
    record: AnyRecord | null;
    answer: Hsl | null;
  };
  /** 大画面の発表が終わるまでは null。 */
  total: number | null;
  rank: number | null;
};

/** 役割ごとに届く内容。 */
export type Views = {
  host: PublicView & { players: HostPlayer[]; result: Result | null; ranking: Ranked[] | null };
  projector: PublicView & { players: { id: string; name: string }[]; result: Result | null; ranking: Ranked[] | null };
  player: PublicView & { problem: Problems[EventId] | null; me: Me | null };
};
