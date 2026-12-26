/**
 * `{漢字|かんじ}` を文字とふりがなに分ける。HTML は作らず、データだけを返す。
 * 形が崩れた記法はそのままの文字として扱う。
 * @param {string} source
 * @returns {{ text: string, ruby?: string }[]}
 */
export function parseRuby(source) {
  const parts = [];
  let last = 0;
  for (const match of source.matchAll(/\{([^{}|]+)\|([^{}|]+)\}/g)) {
    if (match.index > last) parts.push({ text: source.slice(last, match.index) });
    parts.push({ text: match[1], ruby: match[2] });
    last = match.index + match[0].length;
  }
  if (last < source.length) parts.push({ text: source.slice(last) });
  return parts;
}

/** ふりがなを除いた、画面に出る本文だけを返す。
 * @param {string} source
 * @returns {string} */
export function stripRuby(source) {
  return parseRuby(source)
    .map((part) => part.text)
    .join("");
}
