/** サーバーと画面の両方で使う決まりごと。 */
export const GAME_TITLE = "以心伝心パネル";
export const GAME_DESCRIPTION = "味方とそろえて、敵とずらす陣取りゲーム";
export const MAX_PLAYERS = 60;
export const NAME_MAX = 12;
export const TOPIC_MAX = 60;
export const PANEL_COUNT = 25;
export const TEAMS_MIN = 2;
export const TEAMS_MAX = 4;
export const TEAMS_DEFAULT = 3;
export const ROUNDS_MIN = 1;
export const ROUNDS_MAX = 20;
export const ROUNDS_DEFAULT = 10;

/** 色だけで見分けなくて済むよう、記号も持たせる。 */
export const TEAMS = [
  { name: "赤", mark: "●" },
  { name: "青", mark: "▲" },
  { name: "緑", mark: "■" },
  { name: "黄", mark: "◆" },
];
