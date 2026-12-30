export type Phase = "lobby" | "poll" | "answering" | "spread" | "reveal" | "ranking" | "void" | "final";
export type Measure = "diff" | "ratio";
/** 1〜3は近い順。near は、順位の外だが10%以内。 */
export type Place = 1 | 2 | 3 | "near" | null;
export type Ranked = { id: string; name: string; score: number; rank: number };

export type Question = {
  category: string;
  /** poll の間は、自分のことを聞く文になる。 */
  text: string;
  unit: string;
  measure: Measure;
  decimals: number;
  negative: boolean;
  percent: boolean;
};

export type Round = {
  id: number;
  number: number;
  isFinal: boolean;
  question: Question;
  /** poll と answering の残り時間。それ以外は null。 */
  remainingMs: number | null;
  /** 答えた人数。poll の間は、自分のことを答えた人数。 */
  doneCount: number;
  /** 発表するまで null。 */
  answer: null | { value: number; note: string; needleMs: number };
};

/** 全員に見せてよい情報。 */
export type PublicView = {
  phase: Phase;
  playerCount: number;
  total: number;
  categories: string[];
  round: Round | null;
  /** 数えない回になった理由。 */
  voidReason: "few" | "skipped" | null;
};

/** 締め切ったあと、大画面にだけ届く。place と points は発表するまで null。 */
export type Guess = { id: string; name: string; value: number; place: Place; points: number | null };

export type ListItem = { id: string; category: string; text: string; unit: string; answer: number | null; measure: Measure; used: boolean };

export type Views = {
  host: PublicView & {
    completed: number;
    players: { id: string; name: string; online: boolean; done: boolean; score: number }[];
    /** 問題を選べる場面だけ届く。正解は、画面では初め伏せる。 */
    list: ListItem[] | null;
    /** 出題中の正解。集計が済むまでの「ここだけの問題」は null。 */
    secret: number | null;
  };
  projector: PublicView & {
    players: { id: string; name: string; done: boolean }[];
    guesses: Guess[] | null;
    ranking: Ranked[] | null;
  };
  player: PublicView & {
    me: null | {
      name: string;
      score: number;
      rank: number;
      yes: boolean | null;
      guess: number | null;
      result: { place: Place; points: number; exact: boolean } | null;
    };
  };
};
