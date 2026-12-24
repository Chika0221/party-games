// 日本語の文章を、途中で改行したくない「言葉のまとまり」に分ける。

const segmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('ja', { granularity: 'word' }) : null

const HIRAGANA_ONLY = /^[\p{sc=Hiragana}ー]+$/u
const PUNCTUATION_ONLY = /^[\p{P}\p{S}ー]+$/u
const OPENERS_ONLY = /^[\p{Ps}\p{Pi}]+$/u
const ENDS_WITH_OPENER = /[\p{Ps}\p{Pi}]$/u
const ENDS_WITH_BREAK = /[\s。．！？!?、，]$/u
/** 「具体｜的」「安全｜性」のように、前の漢字の言葉に付く字 */
const KANJI_SUFFIX = /^[的性化者風用製式]$/
const ENDS_WITH_KANJI = /\p{sc=Han}$/u
const DIGITS_ONLY = /^\p{Nd}+$/u
const ENDS_WITH_DIGIT = /\p{Nd}$/u

/** 助詞や語尾をつなげる長さの上限。ひらがなだけの長い文がひとかたまりになるのを防ぐ */
const MAX_WITH_ENDING = 12
const MAX_WITH_WORD = 8

/** つなげると元の文章に戻る。「無理｜です。」のように分かれた語尾や句読点は、前の言葉につなげる */
export function phrasesOf(text: string): string[] {
  if (!segmenter) return [text]
  const phrases: string[] = []
  for (const { segment } of segmenter.segment(text)) {
    const previous = phrases.at(-1)
    if (previous !== undefined && sticksTo(previous, segment)) phrases[phrases.length - 1] = previous + segment
    else phrases.push(segment)
  }
  return phrases
}

function sticksTo(previous: string, segment: string): boolean {
  if (/\n$/.test(previous)) return false
  if (/^\s+$/.test(segment)) return true
  if (ENDS_WITH_OPENER.test(previous)) return true
  if (OPENERS_ONLY.test(segment)) return false
  if (PUNCTUATION_ONLY.test(segment)) return !/\s$/.test(previous)
  if (ENDS_WITH_BREAK.test(previous)) return false
  if (DIGITS_ONLY.test(segment) || ENDS_WITH_DIGIT.test(previous)) return true
  if (KANJI_SUFFIX.test(segment) && ENDS_WITH_KANJI.test(previous)) return true
  if (!HIRAGANA_ONLY.test(segment)) return false
  return previous.length + segment.length <= (segment.length <= 2 ? MAX_WITH_ENDING : MAX_WITH_WORD)
}

/** 1文字ずつ並べるときに、直前で折り返してよい文字の位置。chars は文章を順に分けたもの */
export function phraseStarts(chars: readonly string[]): Set<number> {
  const offsets = new Set<number>()
  let offset = 0
  for (const phrase of phrasesOf(chars.join(''))) {
    if (offset > 0) offsets.add(offset)
    offset += phrase.length
  }
  const starts = new Set<number>()
  offset = 0
  chars.forEach((char, i) => {
    if (offsets.has(offset)) starts.add(i)
    offset += char.length
  })
  return starts
}
