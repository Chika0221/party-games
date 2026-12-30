/** 総合結果に出す、短い振り返り。 */

const NAMES_SHOWN = 4;

const listNames = (names) =>
  names.length > NAMES_SHOWN
    ? `${names.slice(0, NAMES_SHOWN).join("、")} ほか${names.length - NAMES_SHOWN}人`
    : names.join("、");

/** 数 → 選んだ人数。 */
function countNumbers(entries) {
  const counts = new Map();
  for (const { numbers } of entries) for (const n of numbers) counts.set(n, (counts.get(n) ?? 0) + 1);
  return counts;
}

/** 多い順。同じなら小さい数を先にする。 */
const mostOf = (counts) => [...counts].sort(([a, x], [b, y]) => y - x || a - b)[0];

export function makeHighlights({ players, history }) {
  const rounds = history
    .filter((past) => !past.void)
    .map((past) => ({ ...past, counts: countNumbers(past.entries) }));
  if (rounds.length === 0) return [];
  const highlights = [];

  const [popular, total] = mostOf(countNumbers(rounds.flatMap((past) => past.entries)));
  if (total > 1) highlights.push({ title: "いちばん人気だった数", value: String(popular), text: `全部で${total}回えらばれた` });

  const [worst] = rounds
    .map((past) => ({ round: past.number, top: mostOf(past.counts) }))
    .sort((a, b) => b.top[1] - a.top[1]);
  if (worst.top[1] > 1) highlights.push({ title: "いちばん大きなかぶり", value: `${worst.top[1]}人`, text: `第${worst.round}回の「${worst.top[0]}」` });

  // 人ごとの、参加した回数とかぶった回数。
  const records = players
    .map((player) => {
      const played = rounds.filter((past) => past.entries.some((e) => e.id === player.id));
      const clashed = played.filter((past) =>
        past.entries.find((e) => e.id === player.id).numbers.some((n) => past.counts.get(n) > 1));
      return { name: player.name, played: played.length, clashed: clashed.length };
    })
    .filter((record) => record.played >= 2);
  const never = records.filter((record) => record.clashed === 0);
  const most = Math.max(0, ...records.map((record) => record.clashed));
  if (never.length > 0) {
    highlights.push({ title: "一度もかぶらなかった人", value: `${never.length}人`, text: listNames(never.map((r) => r.name)) });
  } else if (most > 1) {
    const friends = records.filter((record) => record.clashed === most);
    highlights.push({ title: "いちばん気が合った人", value: `${most}回`, text: `${listNames(friends.map((r) => r.name))}がかぶった` });
  }
  return highlights;
}
