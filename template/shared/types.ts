export type Phase = "lobby" | "answering" | "reveal";
export type Player = { id: string; name: string };

/** 全員に見せてよい情報。answers は発表するまで null。 */
export type PublicView = {
  phase: Phase;
  playerCount: number;
  round: null | {
    id: number;
    topic: string;
    answeredCount: number;
    answers: null | { playerId: string; name: string; text: string }[];
  };
};

/** 役割ごとに届く内容。 */
export type Views = {
  host: PublicView & { players: (Player & { online: boolean; answered: boolean })[] };
  projector: PublicView & { players: Player[] };
  player: PublicView & { me: null | { name: string; answer: string | null } };
};
