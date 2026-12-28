/** サーバーと画面の両方で使う決まりごと。部屋コードの決まりは party-kit/shared にある。 */
export const GAME_TITLE = "なんにんイエス？";
export const GAME_DESCRIPTION = "会場の何人が YES と答えたかを当てるゲーム";
export const MAX_PLAYERS = 60;
export const MAX_PLAYERS_PER_DEVICE = 5;
export const NAME_MAX = 12;
export const TOPIC_MAX = 60;
/** ふりがな記法の記号と読みを含めた、入力欄としての上限。 */
export const TOPIC_RAW_MAX = 300;
export const MAX_CUSTOM_TOPICS = 100;
export const ROUNDS_MIN = 1;
export const ROUNDS_MAX = 30;
export const ROUNDS_DEFAULT = 10;
/** この人数以下の世代は単独で公開しない。 */
export const SMALL_GROUP_MAX = 2;

/** 若い順。隣どうしをまとめるので順番に意味がある。 */
export const GENERATIONS = [
  { id: "elementary", label: "小学生" },
  { id: "teen", label: "中高生" },
  { id: "twenties", label: "18〜29歳" },
  { id: "thirties", label: "30代以上" },
];
