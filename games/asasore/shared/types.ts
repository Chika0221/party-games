/** 考え中 → 回答済み（伏せた状態） → オープン */
export type Status = "thinking" | "answered" | "opened";

/** answer はオープンするまで null。 */
export type Player = { id: string; number: number; name: string; status: Status; answer: string | null };

type Common = { topic: string; correctAnswer: string | null };

/** 役割ごとに届く内容。 */
export type Views = {
  host: Common & { players: (Player & { online: boolean })[] };
  projector: Common & { players: Player[] };
  /** me は本人だけに届くので、オープン前の回答も入る。roundId はお題が変わるたびに増える。 */
  player: { topic: string; roundId: number; me: null | { number: number; name: string; status: Status; answer: string } };
};
