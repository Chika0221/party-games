export type Phase = "lobby" | "answering" | "closed" | "reveal" | "finished";
export type TeamStatus = "none" | "split" | "lost" | "tie" | "captured" | "defended";
export type TeamResult = { team: number; answered: number; panel: number | null; votes: number; status: TeamStatus };
export type Score = { team: number; panels: number; rank: number };
export type Player = { id: string; name: string; team: number };
export type PublicView = {
  code: string; phase: Phase; teamCount: number; totalRounds: number;
  words: string[]; owners: (number | null)[]; scores: Score[]; playerCount: number;
  round: null | {
    id: number; number: number; topic: string; answeredCount: number;
    result: null | { teams: TeamResult[]; changed: number[] };
  };
};
export type Views = {
  host: PublicView & { board: number; players: (Player & { online: boolean })[]; topics: { text: string; used: boolean }[] };
  projector: PublicView & { players: Player[] };
  player: PublicView & { me: null | { name: string; team: number; pick: number | null } };
};
export type Reply<T = object> = ({ ok: true } & T) | { ok: false; code: string; message: string };
