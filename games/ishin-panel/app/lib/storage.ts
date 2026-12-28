/** 端末ごとの合言葉の保存先。保存が禁止された環境でも、開いている間は遊べるようにする。 */
const memory = new Map<string, string>();

export const hostKey = (code: string) => `ishin-panel:host:${code}`;
export const deviceKey = (code: string) => `ishin-panel:device:${code}`;

export function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}

export function writeStorage(key: string, value: string) {
  memory.set(key, value);
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // プライベートモードなど。memory 側だけで続ける。
  }
}
