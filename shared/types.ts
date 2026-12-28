/** server/game.mjs の build*View が送る形。 */
export type Phase =
  | "lobby"
  | "answering"
  | "closed"
  | "reveal_count"
  | "reveal_winners"
  | "reveal_generations"
  | "ranking"
  | "final_third"
  | "final_second"
  | "finished";

export type Place = "exact" | "near" | "next";

export type Round = {
  id: number;
  number: number;
  isFinal: boolean;
  topicText: string;
  answeredCount: number;
};

export type Winner = { id: string; name: string; guess: number; place: Place; points: number };
export type GenerationGroup = { generations: string[]; total: number; yes: number };
export type Ranked = { id: string; name: string; score: number; rank: number };
export type Topic = { id: string; text: string; used: boolean; custom: boolean };

type Common = {
  code: string;
  phase: Phase;
  playerCount: number;
  totalRounds: number;
  roundsCompleted: number;
  round: Round | null;
  yesCount: number | null;
};

type Reveal = {
  winners: Winner[] | null;
  generations: { groups: GenerationGroup[] | null } | null;
  ranking: Ranked[] | null;
};

export type ProjectorView = Common &
  Reveal & { role: "projector"; players: { id: string; name: string; answered: boolean }[] };

/** score は、最終問題の結果から優勝の発表までは null。 */
export type HostPlayer = { id: string; name: string; score: number | null; answered: boolean; connected: boolean };
export type HostView = Common & Reveal & { role: "host"; players: HostPlayer[]; topics: Topic[] };

type AnswerStatus = "answered" | "missed" | "late";
export type OwnGuess = { status: AnswerStatus; guess: number | null };
export type OwnResult = {
  status: AnswerStatus;
  guess: number | null;
  place: Place | null;
  points: number;
};
export type Me = {
  id: string;
  name: string;
  score: number | null;
  answered: boolean;
  /** 締め切りから人数の発表までだけ届く。 */
  ownGuess: OwnGuess | null;
  result: OwnResult | null;
  rank: number | null;
};
export type PlayerView = Common & { role: "player"; me: Me[] };

export type Views = { host: HostView; projector: ProjectorView; player: PlayerView };

export type Reply<T = object> = ({ ok: true } & T) | { ok: false; code: string; message: string };
