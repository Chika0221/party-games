/** サーバーと画面の両方で使う決まりごと。 */
export const GAME_TITLE = "うそつき辞典";
export const GAME_DESCRIPTION = "見たことのない言葉に、もっともらしいうその意味を付けて、本物を見抜くゲーム";
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 60;
export const NAME_MAX = 12;
export const FAKE_MAX = 40;
export const WORD_MAX = 12;
export const YOMI_MAX = 20;

export const ROUNDS_MIN = 1;
export const ROUNDS_MAX = 30;
/** 1つ押すだけで決まる数。ほかの数も、増減のボタンで選べる。 */
export const ROUND_PRESETS = [3, 5, 10];
export const ROUNDS_DEFAULT = 3;

export const WRITING_MS = 90_000;
export const VOTING_MS = 45_000;
/** 全員が済んだあと、書き直しや押し間違いのために残す時間。 */
export const GRACE_MS = 3_000;

/** 選択肢に入れる参加者のうその数。 */
export const PICK_MAX = 5;
/** 参加者のうそが足りないとき、本物と合わせてこの数になるまで編集部のうそを足す。 */
export const OPTIONS_MIN = 4;
export const BEST_MAX = 6;

export const POINT_HIT = 2;
export const POINT_SAME = 3;
/** 自分のうそに入った票で、1回にもらえる点の上限。 */
export const FOOLED_MAX = 5;
