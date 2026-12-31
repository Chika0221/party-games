// 大画面の効果音。はじめから鳴らし、ブラウザに止められたら、画面への最初の操作で鳴らす。

import { Volume2, VolumeX } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { RoomState } from '../../../../shared/protocol.ts'
import type { SendRequest, ShowClock } from '../../lib/connection.ts'
import { prefersReducedMotion } from '../../lib/show.ts'
import { loadSounds } from './soundFiles.ts'
import { soundPlan } from './soundPlan.ts'
import { SoundPlayer } from './soundPlayer.ts'

const OFF_KEY = 'oogiri-live:sound-off'
const GESTURES = ['pointerdown', 'pointerup', 'click', 'keydown'] as const

/** この大画面だけ音を止めたことは、再読み込みしても、タブを閉じるまで覚えておく */
function loadOff() {
  try {
    return sessionStorage.getItem(OFF_KEY) === '1'
  } catch {
    return false
  }
}
function saveOff(off: boolean) {
  try {
    sessionStorage.setItem(OFF_KEY, off ? '1' : '0')
  } catch {
    // 保存できなければ、開いている間だけ効く
  }
}

interface ScreenSoundProps {
  room: RoomState
  likes: number
  deadline: number | null
  show: ShowClock
  online: boolean
  send: SendRequest
}

export function ScreenSound({ room, likes, deadline, show, online, send }: ScreenSoundProps) {
  const [player] = useState(() => new SoundPlayer({ createContext: () => new AudioContext(), load: loadSounds }))
  const status = useSyncExternalStore(player.subscribe, player.getStatus)
  const on = status === 'on'
  const muted = room.sound?.muted ?? false
  const volume = room.sound?.volume ?? 0

  useEffect(() => {
    if (!loadOff()) void player.enable()
    const unlock = () => player.unlock()
    for (const type of GESTURES) window.addEventListener(type, unlock, true)
    const resync = () => document.visibilityState === 'visible' && player.resync()
    document.addEventListener('visibilitychange', resync)
    return () => {
      document.removeEventListener('visibilitychange', resync)
      for (const type of GESTURES) window.removeEventListener(type, unlock, true)
      player.dispose()
    }
  }, [player])

  useEffect(() => player.setVolume({ muted, volume }), [player, muted, volume])
  useEffect(() => player.setPlan(soundPlan(room, show, deadline, prefersReducedMotion())), [player, room, show, deadline])

  // つなぎ直すとサーバーでは別の接続になるので、そのたびに知らせる
  useEffect(() => {
    if (online) void send('screen:sound', { enabled: on })
  }, [online, on, send])

  // 時間切れのほか、枠が埋まったときや司会が締め切ったときも鳴らす。切れている間に変わったときは鳴らさない
  const { phase } = room
  const previousPhase = useRef(phase)
  useEffect(() => {
    if (online && previousPhase.current === 'answering' && phase === 'checking') player.playNow('timeUp')
    previousPhase.current = phase
  }, [player, online, phase])

  const answerId = room.presenting?.answerId
  const previousLikes = useRef({ answerId, likes })
  useEffect(() => {
    const previous = previousLikes.current
    previousLikes.current = { answerId, likes }
    if (answerId && previous.answerId === answerId && likes > previous.likes) player.playLike()
  }, [player, answerId, likes])

  if (on) {
    const Icon = muted || volume === 0 ? VolumeX : Volume2
    return (
      <button
        type="button"
        title="この大画面の音を止める"
        aria-label="この大画面の音を止める"
        onClick={() => {
          saveOff(true)
          player.disable()
        }}
        className="fixed top-0 left-1/2 z-10 -translate-x-1/2 cursor-pointer px-3 py-1 opacity-30 hover:opacity-100 focus-visible:opacity-100"
      >
        <Icon aria-hidden className="size-4" />
      </button>
    )
  }
  if (status === 'loading' || status === 'blocked') {
    // 押すと鳴り始めるので、ボタンにしない。ボタンにすると、同じ1回で止めることにもなってしまう
    return (
      <p role="status" className="fixed top-0 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 px-3 py-1 text-sm whitespace-nowrap opacity-60">
        <VolumeX aria-hidden className="size-4" />
        {status === 'loading' ? '音を準備しています…' : '画面を押すと音が出ます'}
      </p>
    )
  }
  return (
    <button
      type="button"
      onClick={() => {
        saveOff(false)
        void player.enable()
      }}
      // 待機中は参加者の見出し、進行中は回答の番号と重ならない場所に置く
      className={`fixed top-2 z-10 ${phase === 'lobby' ? 'right-4' : 'left-1/2 -translate-x-1/2'} flex min-h-11 cursor-pointer items-center gap-2 rounded-full border-2 border-foreground bg-background px-5 font-bold whitespace-nowrap text-foreground shadow-md hover:bg-muted`}
    >
      <VolumeX aria-hidden className="size-5" />
      {status === 'error' ? '音を出せませんでした。もう一度試す' : '音を出す（今は無音です）'}
    </button>
  )
}
