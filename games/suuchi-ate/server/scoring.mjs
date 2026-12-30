/** 近さ、得点、順位の計算。 */
import { EXACT_BONUS, NEAR_POINTS, NEAR_RATE, PLACE_POINTS } from "../shared/constants.mjs";

/** 正解からの遠さ。小数の計算の誤差で、同じ近さが違う順位にならないように丸める。 */
export function distance(measure, answer, value) {
  const raw = measure === "ratio" ? Math.max(value / answer, answer / value) - 1 : Math.abs(value - answer);
  return Number(raw.toPrecision(9));
}

/**
 * 近い順に得点を付ける。同じ近さは同じ点で、次の順位は人数分とばす。
 * @param {{ id: string, value: number }[]} guesses
 * @returns {{ id: string, value: number, place: 1 | 2 | 3 | "near" | null, exact: boolean, points: number }[]} 近い順
 */
export function scoreGuesses(guesses, { answer, measure }, multiplier = 1) {
  const sorted = guesses
    .map((guess) => ({ ...guess, far: distance(measure, answer, guess.value) }))
    .sort((a, b) => a.far - b.far);
  const limit = Math.abs(answer) * NEAR_RATE * (1 + 1e-9);
  return sorted.map(({ id, value, far }) => {
    const rank = sorted.findIndex((other) => other.far === far) + 1;
    const exact = far === 0;
    const near = Math.abs(value - answer) <= limit;
    const place = rank <= PLACE_POINTS.length ? rank : near ? "near" : null;
    const base = Math.max(PLACE_POINTS[rank - 1] ?? 0, near ? NEAR_POINTS : 0) + (exact ? EXACT_BONUS : 0);
    return { id, value, place, exact, points: base * multiplier };
  });
}

/** 同点は同順位（1位, 1位, 3位）。 */
export function rankPlayers(players) {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  return sorted.map(({ id, name, score }) => ({ id, name, score, rank: sorted.findIndex((p) => p.score === score) + 1 }));
}
