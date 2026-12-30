/** 0〜1 を長さで表す棒。from を渡すと、そこから伸びる。 */
export function Bar({ value, from = 0 }: { value: number; from?: number }) {
  const [a, b] = [from, value].map((n) => Math.min(1, Math.max(0, n))).sort((x, y) => x - y);
  return (
    <span className="bar" aria-hidden="true">
      <i style={{ left: `${a * 100}%`, width: `${Math.max(1.5, (b - a) * 100)}%` }} />
      {from > 0 && <em style={{ left: `${from * 100}%` }} />}
    </span>
  );
}
