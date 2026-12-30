import type { Schedule } from "./rhythm.mjs";

export type Phase = "lobby" | "ready" | "playing" | "result" | "final";
export type Team = "red" | "white";
export type PerTeam<T> = Record<Team, T>;

/** 引き合っている1本。elapsed は「はじめ！」からのミリ秒で、カウントダウン中は負の数。 */
export type Leg = Schedule & {
  id: number;
  kind: "practice" | "match";
  overtime: boolean;
  elapsed: number;
  /** スマホが連打をまとめて送る間隔。 */
  reportMs: number;
  /** 印の位置。1 で赤組の線、-1 で白組の線。 */
  pos: number;
  /** 「ふんばれ！」で長押ししている人の割合。 */
  hold: PerTeam<number>;
};

export type TeamStats = {
  /** 1人あたり1秒の連打。 */
  pace: number;
  /** 合図ぴったりの割合（0〜100）。 */
  rate: number;
  best: null | { name: string; beat: number };
};

export type Result = {
  /** 引き分けなら null。 */
  winner: Team | null;
  /** 線まで引ききったか。 */
  crossed: boolean;
  overtime: boolean;
  pos: number;
  teams: PerTeam<TeamStats>;
};

/** 全員に見せてよい情報。 */
export type PublicView = {
  phase: Phase;
  /** 先に取れば勝ちになる本数。 */
  target: 1 | 2;
  /** いま何本目か。 */
  legNo: number;
  score: PerTeam<number>;
  champion: Team | null;
  leg: Leg | null;
  result: Result | null;
};

export type Views = {
  host: PublicView & {
    practiced: boolean;
    interrupted: boolean;
    players: { id: string; name: string; team: Team; online: boolean }[];
  };
  projector: PublicView & { interrupted: boolean; players: { id: string; name: string; team: Team }[] };
  player: PublicView & { me: null | { name: string; team: Team; taps: number; beat: number } };
};
