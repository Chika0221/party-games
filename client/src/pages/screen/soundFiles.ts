// 効果音のファイル。作者とライセンスは assets/sounds/CREDITS.md にある。
// no-inline を付けないと、小さい音が JavaScript に埋め込まれ、参加者のスマホにも届いてしまう。

import applause from '../../assets/sounds/applause.mp3?url&no-inline'
import countdown from '../../assets/sounds/countdown.wav?url&no-inline'
import drumroll from '../../assets/sounds/drumroll.mp3?url&no-inline'
import first from '../../assets/sounds/first.mp3?url&no-inline'
import key from '../../assets/sounds/key.wav?url&no-inline'
import like from '../../assets/sounds/like.wav?url&no-inline'
import noWinner from '../../assets/sounds/no-winner.mp3?url&no-inline'
import row from '../../assets/sounds/row.mp3?url&no-inline'
import tick from '../../assets/sounds/tick.wav?url&no-inline'
import timeUp from '../../assets/sounds/time-up.mp3?url&no-inline'
import title from '../../assets/sounds/title.mp3?url&no-inline'
import type { SoundName } from './soundPlan.ts'

const FILES: Record<SoundName, string> = { applause, countdown, drumroll, first, key, like, noWinner, row, tick, timeUp, title }
const LOAD_TIMEOUT_MS = 20_000

/** 読み込めた音だけを返す */
export async function loadSounds(context: AudioContext): Promise<Map<SoundName, AudioBuffer>> {
  const buffers = new Map<SoundName, AudioBuffer>()
  const signal = AbortSignal.timeout(LOAD_TIMEOUT_MS)
  await Promise.all(
    (Object.entries(FILES) as [SoundName, string][]).map(async ([name, url]) => {
      try {
        const response = await fetch(url, { signal })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        buffers.set(name, await context.decodeAudioData(await response.arrayBuffer()))
      } catch (error) {
        console.warn(`効果音 ${name} を読み込めませんでした`, error)
      }
    }),
  )
  return buffers
}
