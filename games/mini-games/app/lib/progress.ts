/** 競技の途中経過。端末の中にだけ残し、読み込み直したときに途中から続ける。 */
type Saved = { roundId: number; data: unknown; finished?: { record: object | null } };
const keyOf = (code: string) => `mini-games:play:${code}`;

export function loadProgress(code: string, roundId: number): Saved {
  try {
    const saved: Saved = JSON.parse(localStorage.getItem(keyOf(code)) ?? "null");
    if (saved?.roundId === roundId) return saved;
  } catch {
    // 保存できない設定の端末では、続きからにならないだけで遊べる。
  }
  return { roundId, data: null };
}

export function saveProgress(code: string, saved: Saved) {
  try {
    localStorage.setItem(keyOf(code), JSON.stringify(saved));
  } catch {
    // 上と同じ。
  }
}
