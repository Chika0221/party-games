export type Phase = "lobby" | "words" | "talk" | "vote" | "guess" | "judge" | "result" | "final";
export type Outcome = "caught" | "reversed" | "escaped" | "draw";
export type Word = { text: string; yomi: string | null };
/** 届いた時点からの残りと経過。端末の時計は使わない。 */
export type Clock = { leftMs: number; elapsedMs: number; totalMs: number };
export type Settings = { groupSize: number; talkMinutes: number; shuffle: boolean };

export type GroupResult = {
  outcome: Outcome;
  members: { id: string; name: string; wolf: boolean; points: number; votes: number; votedFor: string | null }[];
  guesses: { name: string; text: string; correct: boolean }[];
};

export type GroupCard = {
  index: number;
  members: { id: string; name: string }[];
  wolfCount: number;
  /** 人が減って引き分けになった。 */
  drawn: boolean;
  seen: number;
  voted: number;
  /** ウルフを見つけたか。投票を締め切るまでは null。 */
  found: boolean | null;
  guessDone: boolean;
  /** 結果発表まで null。 */
  result: GroupResult | null;
};

export type Round = {
  id: number;
  number: number;
  /** 司会者が作った言葉か。 */
  custom: boolean;
  /** 引き分けの組を除いた人数。 */
  total: number;
  seen: number;
  voted: number;
  /** 結果発表まで null。司会者にだけは、逆転の判定から届く。 */
  words: { citizen: Word; wolf: Word } | null;
};

export type PublicView = { phase: Phase; playerCount: number; clock: Clock | null; round: Round | null };
export type Standing = { id: string; name: string; score: number; rank: number };
export type Judgement = { playerId: string; name: string; group: number; text: string | null; correct: boolean; auto: boolean };

/** 役割ごとに届く内容。 */
export type Views = {
  host: PublicView & {
    settings: Settings;
    groups: GroupCard[];
    players: {
      id: string; name: string; score: number; online: boolean;
      group: number | null; seen: boolean; voted: boolean;
    }[];
    /** 逆転の判定。判定の場面だけ。 */
    judgements: Judgement[];
    topicsLeft: number;
  };
  projector: PublicView & { players: { id: string; name: string }[]; groups: GroupCard[]; standings: Standing[] | null };
  player: PublicView & {
    me: null | {
      id: string; name: string; score: number; rank: number;
      word: Word | null; seen: boolean; vote: string | null;
      /** 見つかったウルフとして、逆転の答えを入れられる。 */
      canGuess: boolean; guess: string | null;
    };
    /** 自分の組。 */
    group: GroupCard | null;
  };
};
