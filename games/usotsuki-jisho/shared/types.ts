export type Phase = "lobby" | "writing" | "check" | "voting" | "reveal" | "best" | "scores" | "final";

/** めくったあとの中身。editor は辞典編集部のうそ。 */
export type OptionResult = { kind: "real" | "player" | "editor"; authors: string[]; voters: string[] };
/** result は、めくるまで null。 */
export type Option = { id: string; text: string; result: OptionResult | null };
export type RankRow = { id: string; name: string; score: number; gain: number; rank: number };

/** 全員に見せてよい情報。 */
export type PublicView = {
  phase: Phase;
  /** 場面の合言葉。司会者の二度押しで、場面を飛ばさないために使う。 */
  step: string;
  totalRounds: number;
  playerCount: number;
  round: null | {
    id: number;
    number: number;
    isFinal: boolean;
    word: string;
    yomi: string;
    /** 締め切りまでの残りミリ秒。届いた時点から数える。 */
    msLeft: number | null;
    /** 書いた人、または投票した人の数。 */
    doneCount: number;
    /** 投票が始まるまで null。 */
    options: Option[] | null;
    revealed: number;
    /** いちばん新しくめくった選択肢。 */
    latest: string | null;
    /** 豆知識。本物をめくるまで空。 */
    note: string;
  };
  best: null | { text: string; authors: string[] }[];
  ranking: null | RankRow[];
};

export type GroupStatus = "ok" | "out" | "same";

/** この回の得点の内わけ。最後の回は2倍にした後の点。 */
export type Gain = { hit: number; fooled: number; same: number; total: number };

/** 役割ごとに届く内容。 */
export type Views = {
  host: PublicView & {
    /** 終わった回の数。 */
    completed: number;
    players: { id: string; name: string; online: boolean; done: boolean; score: number | null }[];
    /** 次に出す言葉。lobby と scores だけ。 */
    next: null | { word: string; yomi: string; meaning: string };
    /** 本物の意味。言葉を出している間だけ。 */
    meaning: string | null;
    /** 集まったうそ。作者は、司会者にも見せない。 */
    groups: null | { id: string; text: string; count: number; status: GroupStatus }[];
    /** ボツの名作として流せる数。 */
    bestCount: number;
  };
  projector: PublicView & { players: { id: string; name: string; done: boolean }[] };
  player: PublicView & {
    me: null | {
      name: string;
      /** 自分が書いたうそ。 */
      text: string | null;
      /** 自分のうその選択肢。選ばれなかったときと書いていないときは null。 */
      own: string | null;
      vote: string | null;
      gain: Gain | null;
      score: number | null;
      rank: number | null;
    };
  };
};
