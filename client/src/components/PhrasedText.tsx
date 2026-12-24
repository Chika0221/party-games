import { Fragment, useMemo } from 'react'
import { phrasesOf } from '../lib/phrases.ts'

/** 言葉の途中で折り返さない文章。親の要素に phrased クラスを付けて使う */
export function PhrasedText({ text }: { text: string }) {
  const phrases = useMemo(() => phrasesOf(text), [text])
  return phrases.map((phrase, i) => (
    <Fragment key={i}>
      {i > 0 && <wbr />}
      {phrase}
    </Fragment>
  ))
}
