/** 長くなりすぎない名前の並び。入りきらない分は「ほか○人」にする。 */
export function joinNames(names: string[], max: number, suffix = "") {
  const shown = names.slice(0, max).map((name) => name + suffix).join("、");
  return names.length > max ? `${shown}、ほか${names.length - max}人` : shown;
}

/** うそを書いた人。 */
export function authorLabel({ kind, authors }: { kind: string; authors: string[] }, max = 3) {
  if (kind === "editor") return "辞典編集部";
  return authors.length ? joinNames(authors, max, "さん") : "退出した人";
}
