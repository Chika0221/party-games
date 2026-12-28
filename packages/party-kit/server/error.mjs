/** 利用者に伝えるエラー。message はそのまま画面に出る。 */
export class GameError extends Error {
  /** @param {string} message @param {string} [code] 画面側で見分けたいときの種類 */
  constructor(message, code = "bad_request") {
    super(message);
    this.code = code;
  }
}
