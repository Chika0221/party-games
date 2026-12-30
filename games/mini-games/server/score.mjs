/** 順位と得点。得点は、小数の誤差が出ないように10倍した整数で持つ。 */

/** 小さい key ほど上位。同じ key は同着で、次の順位はその人数分だけ下がる。 */
export function rankBy(items, key) {
  const sorted = [...items].sort((a, b) => key(a) - key(b));
  let rank = 1;
  return sorted.map((item, i) => {
    if (i > 0 && key(item) !== key(sorted[i - 1])) rank = i + 1;
    return { ...item, rank };
  });
}

/** 1位10点、最下位1点の間を均等に分ける。 */
export function pointsFor(rank, count, double) {
  const points = count <= 1 ? 100 : Math.round(100 - (90 * (rank - 1)) / (count - 1));
  return double ? points * 2 : points;
}
