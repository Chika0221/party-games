export type Phase = "lobby" | "brief" | "draw" | "talk" | "vote" | "guess" | "judge" | "show" | "result" | "final";
export type Outcome = "caught" | "reversed" | "escaped" | "draw";
export type Word = { text: string; yomi: string | null };
/** 届いた時点からの残り。端末の時計は使わない。 */
export type Clock = { leftMs: number; totalMs: number };
export type Settings = { groupSize: number; shuffle: boolean };

/** no は組の中の番号。1周の順番で、絵の具の色も決まる。 */
export type Painter = { id: string; name: string; no: number };
/** index は組の中で何本目か。erased が届くのは司会者だけ。 */
export type Stroke = { index: number; no: number; points: number[]; erased?: boolean };

export type GroupResult = {
  outcome: Outcome;
  forger: { no: number; name: string } | null;
  members: { id: string; name: string; forger: boolean; points: number; votes: number; votedFor: string | null }[];
  guess: { text: string; correct: boolean } | null;
};

export type GroupCard = {
  index: number;
  /** 描く順。 */
  members: Painter[];
  /** 人が減って引き分けになった。 */
  drawn: boolean;
  /** 司会者が、大画面に出さないと決めた。 */
  hidden: boolean;
  seen: number;
  voted: number;
  /** 終わった番と、全部の番の数。 */
  turnsDone: number;
  turnsTotal: number;
  /** いま描いている番。no は番の通し番号。 */
  turn: { no: number; playerId: string; nextId: string | null; lap: number; clock: Clock } | null;
  /** 送る必要のない場面と、大画面に出さない絵は null。 */
  strokes: Stroke[] | null;
  /** ニセ画家を見つけたか。投票を締め切るまでは null。 */
  found: boolean | null;
  guessDone: boolean;
  /** 除幕まで null。 */
  result: GroupResult | null;
};

export type Round = {
  id: number;
  number: number;
  /** 司会者が作ったお題か。 */
  custom: boolean;
  genre: string;
  /** 引き分けの組を除いた人数。 */
  total: number;
  seen: number;
  voted: number;
  /** 除幕まで null。司会者には始めから届く。 */
  word: Word | null;
  /** 除幕でいま見せている組。 */
  showIndex: number | null;
};

export type PublicView = { phase: Phase; playerCount: number; totalRounds: number; groupCount: number; clock: Clock | null; round: Round | null };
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
    /** 逆転の判定。答え合わせの場面だけ。 */
    judgements: Judgement[];
    /** いま選べる回数の下限。最後の回のあとなど、変えられない場面では null。 */
    roundsMin: number | null;
    topicsLeft: number;
  };
  /** groups は、除幕の場面では見せている組だけになる。 */
  projector: PublicView & { players: { id: string; name: string }[]; groups: GroupCard[]; standings: Standing[] | null };
  player: PublicView & {
    me: null | {
      id: string; name: string; score: number; rank: number;
      /** この回に入っていなければ null。 */
      role: "painter" | "forger" | null;
      /** 本物の画家だけに届く。 */
      word: Word | null;
      seen: boolean; vote: string | null;
      /** 見つかったニセ画家として、逆転の答えを入れられる。 */
      canGuess: boolean; guess: string | null;
    };
    /** 自分の組。 */
    group: GroupCard | null;
  };
};
