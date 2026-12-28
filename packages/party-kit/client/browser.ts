/** ハブから動かすときの /ゲーム名。単独なら空。vite.config.ts の base で決まる。 */
export const BASE_PATH = import.meta.env.BASE_URL.replace(/\/$/, "");

/** このゲームの中の URL。<a href>、fetch、new Audio、public/ のファイルに使う。 @param path / で始める */
export const withBase = (path: string) => `${BASE_PATH}${path}`;

/** 大画面のQRコードに入れる、参加用の URL。 */
export const playerUrl = (code: string) => `${window.location.origin}${withBase(`/player?room=${code}`)}`;
