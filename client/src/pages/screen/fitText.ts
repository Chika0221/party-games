// 大画面の文字の大きさ。文章の長さから行数を見積もり、枠に収まるいちばん大きい値を選ぶ。

/** 全角を1、半角を0.6とした幅 */
const widthOf = (line: string) => [...line].reduce((sum, c) => sum + (/[\x20-\x7e\uff61-\uff9f]/.test(c) ? 0.6 : 1), 0)

/** 長さはすべて --u の倍数で渡し、返り値も --u の倍数 */
export function fitText(text: string, box: { width: number; height: number; lineHeight: number; max: number; min: number }): number {
  const widths = text.split('\n').map(widthOf)
  for (let size = box.max; size > box.min; size -= 0.1) {
    // 禁則処理で行の終わりが1文字分空くことを見込む
    const perLine = Math.max(1, Math.floor(box.width / size) - 1)
    const lines = widths.reduce((sum, width) => sum + Math.max(1, Math.ceil(width / perLine)), 0)
    if (lines * size * box.lineHeight <= box.height) return size
  }
  return box.min
}

export const units = (n: number) => `calc(var(--u) * ${n})`
