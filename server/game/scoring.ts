// 順位と得点の計算（仕様 3.5）。

const POINTS_BY_RANK = [3, 2, 1]
const HUMAN_POINT = 1

/** 大きい順に並べて順位をつける。同数は同じ順位で、次の順位はその人数分とばす（1, 1, 3） */
export function rankDescending<T>(items: readonly T[], valueOf: (item: T) => number): { item: T; rank: number }[] {
  const sorted = [...items].sort((a, b) => valueOf(b) - valueOf(a))
  let rank = 0
  return sorted.map((item, i) => {
    if (i === 0 || valueOf(item) !== valueOf(sorted[i - 1]!)) rank = i + 1
    return { item, rank }
  })
}

export interface ScoredAnswer {
  answerId: string
  likes: number
  /** 「いいね」が0なら null */
  rank: number | null
  points: number
}

export interface RoundScore {
  /** 順位の順 */
  answers: ScoredAnswer[]
  /** 得点した人だけが入る。キーは参加者の公開用 ID */
  points: Map<string, number>
}

export function totalLikes(answer: { likes: ReadonlyMap<string, number> }): number {
  let total = 0
  for (const count of answer.likes.values()) total += count
  return total
}

/** answers は発表した回答だけ、humanIds は人間側の参加者を渡す */
export function scoreRound(
  answers: readonly { id: string; authorId: string; likes: ReadonlyMap<string, number> }[],
  humanIds: readonly string[],
): RoundScore {
  const points = new Map<string, number>()
  const winners = new Set<string>()
  const scored = rankDescending(answers, totalLikes).map(({ item, rank }): ScoredAnswer => {
    const likes = totalLikes(item)
    if (likes === 0) return { answerId: item.id, likes, rank: null, points: 0 }
    const earned = POINTS_BY_RANK[rank - 1] ?? 0
    if (earned > 0) points.set(item.authorId, earned)
    if (rank === 1) winners.add(item.id)
    return { answerId: item.id, likes, rank, points: earned }
  })

  for (const humanId of humanIds) {
    const most = Math.max(0, ...answers.map((a) => a.likes.get(humanId) ?? 0))
    if (most === 0) continue
    const favorites = answers.filter((a) => a.likes.get(humanId) === most)
    if (favorites.length === 1 && winners.has(favorites[0]!.id)) points.set(humanId, HUMAN_POINT)
  }
  return { answers: scored, points }
}
