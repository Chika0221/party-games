// 大画面の文字の大きさ。文章の長さから行数を見積もり、枠に収まるいちばん大きい値を選ぶ。

import { phrasesOf } from '../../lib/phrases.ts'

/** 全角を1、半角を0.6とした幅 */
const widthOf = (line: string) => [...line].reduce((sum, c) => sum + (/[\x20-\x7e\uff61-\uff9f]/.test(c) ? 0.6 : 1), 0)

/** 行が減るなら、この割合までは文字を小さくする。「無理です。」だけが次の行に残るのを防ぐ */
const SHRINK_TO_SAVE_LINE = 0.85

/** 言葉の途中で折り返さないときの行数。1行に入らない長い言葉だけは途中で折り返す */
function countLines(paragraphs: number[][], perLine: number): number {
  let lines = 0
  for (const phrases of paragraphs) {
    let used = 0
    lines += 1
    for (const width of phrases) {
      if (used > 0 && used + width > perLine) {
        lines += 1
        used = 0
      }
      used += width
      if (used > perLine) {
        lines += Math.ceil(used / perLine) - 1
        used = used % perLine || perLine
      }
    }
  }
  return lines
}

/** 長さはすべて --u の倍数で渡し、返り値も --u の倍数。文章は PhrasedText と同じ区切りで折り返す前提 */
export function fitText(text: string, box: { width: number; height: number; lineHeight: number; max: number; min: number }): number {
  const paragraphs = text.split('\n').map((line) => phrasesOf(line).map(widthOf))
  // 文字ごとの幅の見積もりのずれを、半文字分見込む
  const linesAt = (size: number) => countLines(paragraphs, Math.max(1, box.width / size - 0.5))
  let best = box.min
  for (let size = box.max; size > box.min; size -= 0.1) {
    if (linesAt(size) * size * box.lineHeight <= box.height) {
      best = size
      break
    }
  }
  const lines = linesAt(best)
  for (let size = best; size >= Math.max(box.min, best * SHRINK_TO_SAVE_LINE); size -= 0.1) {
    if (linesAt(size) < lines) return size
  }
  return best
}

/** 1行に収まる大きさ */
export const fitLine = (text: string, width: number, max: number) => Math.min(max, width / Math.max(1, widthOf(text)))

export const units = (n: number) => `calc(var(--u) * ${n})`
