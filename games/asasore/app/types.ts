/** サーバー（server.mjs）が room_state で送る内容 */
export type Player = {
  id: string;
  room_id: string;
  name: string;
  player_number: number;
  answer: string;
  status: "thinking" | "answered" | "opened";
};

export type GameState = {
  id: string;
  current_topic: string;
  players: Player[];
  correct_answer: string | null;
};
