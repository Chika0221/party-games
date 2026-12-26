/**
 * 未使用のお題から1つ選ぶ。`exceptId` は「もう一度引く」で同じものが続くのを防ぐ。
 * @template {{ id: string, used: boolean }} T
 * @param {T[]} topics
 * @param {string | null} [exceptId]
 * @param {() => number} [random]
 * @returns {T | null}
 */
export function pickUnusedTopic(topics, exceptId = null, random = Math.random) {
  const unused = topics.filter((topic) => !topic.used);
  const others = unused.filter((topic) => topic.id !== exceptId);
  const pool = others.length > 0 ? others : unused;
  return pool[Math.floor(random() * pool.length)] ?? null;
}
