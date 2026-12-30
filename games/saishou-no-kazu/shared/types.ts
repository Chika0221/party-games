export type Phase = "lobby" | "intro" | "pick" | "reveal" | "result" | "final";
export type Twist = "normal" | "reverse" | "ban" | "two" | "double";

/** めくった札。まだの札は number しか届かない。names は大画面だけに届く。 */
export type Card = { number: number; open: false } | { number: number; open: true; count: number; names: string[] };
export type Placed = { name: string; number: number; points: number };
export type Outcome = {
  /** 選んだ人が1人以下で、無効になった回。 */
  void: boolean;
  entryCount: number;
  winner: Placed | null;
  second: Placed | null;
  /** 次の回へ持ち越す点。 */
  carry: number;
};
export type Standing = { id: string; name: string; score: number; rank: number };
export type Highlight = { title: string; value: string; text: string };

/** 全員に見せてよい情報。めくっていない札のことは入れない。 */
export type PublicView = {
  phase: Phase;
  totalRounds: number;
  twists: boolean;
  playerCount: number;
  /** 予告と、選ぶ場面の残り時間。 */
  leftMs: number | null;
  round: null | {
    id: number;
    number: number;
    isLast: boolean;
    twist: Twist;
    limit: number;
    /** 使えない数。 */
    banned: number | null;
    /** 1人が選べる数の個数。 */
    picksPerPlayer: number;
    prize: number;
    secondPrize: number;
    /** 勝者の点のうち、前の回からの持ち越し。 */
    carried: number;
    onlineCount: number;
    pickedCount: number;
    /** めくった枚数と、めくる枚数。 */
    opened: number;
    openTotal: number;
    /** 最後にめくった札。 */
    last: { number: number; count: number } | null;
    /** めくった中での、いまの1番。 */
    leader: { name: string; number: number } | null;
    outcome: Outcome | null;
  };
};

export type MyCard = {
  number: number;
  state: "hidden" | "alone" | "clash";
  /** かぶった相手。長くなるので2人まで。 */
  withNames: string[];
  withCount: number;
};

/** 役割ごとに届く内容。 */
export type Views = {
  host: PublicView & {
    players: { id: string; name: string; score: number; online: boolean; picked: boolean }[];
  };
  projector: PublicView & {
    players: { id: string; name: string; picked: boolean; online: boolean }[];
    cards: Card[] | null;
    standings: Standing[] | null;
    highlights: Highlight[] | null;
  };
  player: PublicView & {
    me: null | {
      name: string;
      score: number;
      rank: number;
      cards: MyCard[];
      /** めくった中での自分の順番。1が先頭。なければ null。 */
      place: number | null;
      /** この回でもらった点。結果が出るまでは null。 */
      gained: number | null;
    };
  };
};
