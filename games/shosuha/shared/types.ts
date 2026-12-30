export type Phase = "lobby" | "question" | "closed" | "count" | "result" | "final";
export type Side = "a" | "b";
export type Person = { id: string; name: string };
export type Option = { emoji: string; text: string };

/** 開票の結果。人数だけで、誰がどちらかは含まない。 */
export type Outcome = {
  /** split: 差がついた、tie: 同数、same: 全員が同じ側、void: 誰も答えなかった */
  kind: "split" | "tie" | "same" | "void";
  a: number;
  b: number;
  /** 答えなかった生存者 */
  none: number;
  /** 生き残った側。差がつかなければ null */
  survive: Side | null;
  outCount: number;
  hitCount: number;
};

/** 全員に見せてよい情報。 */
export type PublicView = {
  phase: Phase;
  playerCount: number;
  aliveCount: number;
  /** 今の場面の残り時間と、始まってからの時間（ミリ秒）。届いた時点から数える */
  leftMs: number | null;
  elapsedMs: number;
  round: null | {
    id: number;
    number: number;
    reversed: boolean;
    question: string;
    a: Option;
    b: Option;
    answeredCount: number;
    /** 予想できる人と、予想した人の数 */
    guesserCount: number;
    guessedCount: number;
    /** result になるまで null */
    outcome: Outcome | null;
  };
  /** result のとき、次が逆転問題になるか */
  nextReversed: boolean;
  /** result のとき、決着がついたか */
  over: boolean;
  /** 直前の開票のあとに復活した人 */
  revived: Person[];
};

/** 開票で大画面に出す名札。 */
export type Ballots = { a: Person[]; b: Person[]; none: Person[]; aCount: number; bCount: number };

export type PlayerResult = "safe" | "out" | "revived" | "hit" | "miss" | "none";

/** 役割ごとに届く内容。 */
export type Views = {
  host: PublicView & {
    players: (Person & { online: boolean; alive: boolean; points: number })[];
    usedTopicIds: number[];
    /** いま復活できる人数。使えないときは 0 */
    reviveCount: number;
    reviveUsed: boolean;
  };
  projector: PublicView & {
    /** lobby は参加者、result と final は生き残っている人。ほかの場面は空 */
    people: Person[];
    ballots: Ballots | null;
    masters: Person[];
    masterPoints: number;
  };
  player: PublicView & {
    me: null | {
      name: string;
      alive: boolean;
      points: number;
      choice: Side | null;
      result: PlayerResult | null;
      /** 脱落した問題の番号。途中参加なら null */
      outAt: number | null;
      master: boolean;
    };
  };
};
