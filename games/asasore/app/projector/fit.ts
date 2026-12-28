/**
 * 文字数に合わせて、枠からはみ出さない最大の文字サイズ（CSS の値）を作る。
 * 1行から maxLines 行まで試し、一番大きくできる行数を使う。
 * @param width 枠の幅 @param height 枠の高さ @param max 文字サイズの上限（どれも CSS の長さ）
 */
export function fitText(text: string, { width, height, max, maxLines }: { width: string; height: string; max: string; maxLines: number }) {
  const length = Math.max(1, [...text].length);
  const sizes = Array.from({ length: maxLines }, (_, i) => {
    const lines = i + 1;
    // 句読点などの禁則で行がずれる分として、折り返すときは1行に1文字の余裕を持たせる。
    const perLine = Math.ceil(length / lines) + (lines > 1 ? 1 : 0.2);
    return `min(${width} / ${perLine}, ${height} / ${lines * 1.25})`;
  });
  return `min(${max}, max(${sizes.join(", ")}))`;
}

/** 全員の枠が1画面に収まる列の数。大きな枠を保てるよう、人数が増えたときだけ細かくする。 */
export function columnsFor(count: number) {
  if (count <= 15) return 5;
  if (count <= 18) return 6;
  if (count <= 28) return 7;
  if (count <= 40) return 8;
  return 10;
}
