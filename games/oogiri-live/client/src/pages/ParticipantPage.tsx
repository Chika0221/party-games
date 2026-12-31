import { useEffect, useState, type ReactNode } from 'react'
import type { RoomState, SelfState } from '../../../shared/protocol.ts'
import { MIN_PLAYERS } from '../../../shared/rules.ts'
import { AnswerMessage, DISCLAIMER, LookAtScreen, QuestionMessage } from '../components/chat.tsx'
import { Countdown } from '../components/Countdown.tsx'
import { ConnectionBanner, EndedPage, Page } from '../components/layout.tsx'
import { NameForm } from '../components/NameForm.tsx'
import { QuestionForm } from '../components/QuestionForm.tsx'
import { RoomGate } from '../components/RoomGate.tsx'
import { Button } from '../components/ui/button.tsx'
import { checkRoom, isRoomLost, useRoomConnection, type SendRequest } from '../lib/connection.ts'
import { followParty } from '../lib/next.ts'
import { loadToken, removeToken, saveToken } from '../lib/tokens.ts'
import { AnswerForm } from './participant/AnswerForm.tsx'
import { LikeButton } from './participant/LikeButton.tsx'
import { FinalView, ResultView } from './participant/results.tsx'

export function ParticipantPage({ code }: { code: string }) {
  const [token, setToken] = useState(() => loadToken('participant', code))

  if (token) {
    return <JoinedView code={code} token={token} onForget={() => setToken(null)} />
  }
  return (
    <JoinPage
      code={code}
      onJoined={(newToken) => {
        // 保存できなくても、このページを開いている間は遊べる
        saveToken('participant', code, newToken)
        setToken(newToken)
      }}
    />
  )
}

/** 名前を入れて参加する。部屋がなければ、名前を聞く前に知らせる */
function JoinPage({ code, onJoined }: { code: string; onJoined: (token: string) => void }) {
  const [state, setState] = useState<'checking' | 'open' | 'lost'>('checking')
  const [unreachable, setUnreachable] = useState(false)

  useEffect(() => {
    let current = true
    void checkRoom(code).then((result) => {
      // つながらないときは入力欄を出し、参加するときにもう一度試す
      if (!current) return
      setState(!result.ok && result.error === 'room_not_found' ? 'lost' : 'open')
      if (!result.ok && result.error === 'unreachable') setUnreachable(true)
    })
    return () => {
      current = false
    }
  }, [code])

  // この画面は接続を保たないので、部屋がないか、つながらなかったときに次の部屋を聞き始める
  useEffect(() => {
    if (state !== 'lost' && !unreachable) return
    const follower = followParty('player', code)
    if (state === 'lost') follower?.gone()
    else follower?.offline()
    return () => follower?.stop()
  }, [state, unreachable, code])

  if (state === 'lost') return <RoomGate page="player" code={code} />
  if (state === 'checking') {
    return (
      <Page>
        <ConnectionBanner online={false} />
      </Page>
    )
  }
  return (
    <Page>
      <ConnectionBanner online={!unreachable} />
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">AIのふり大喜利に参加する</h1>
        <p>部屋コード: {code}</p>
      </header>
      <NameForm code={code} onJoined={onJoined} onRoomLost={() => setState('lost')} onUnreachable={() => setUnreachable(true)} />
    </Page>
  )
}

function JoinedView({ code, token, onForget }: { code: string; token: string; onForget: () => void }) {
  const { online, ended, room, self, likes, deadline, send, retry } = useRoomConnection({
    code,
    role: 'participant',
    token,
  })
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState({ round: 0, text: '' })

  useEffect(() => {
    // replaced は別の画面で続いているので、トークンを残す
    if (ended && ended !== 'replaced') removeToken('participant', code)
    if (ended === 'invalid_token') onForget()
  }, [ended, code, onForget])

  if (isRoomLost(ended)) return <RoomGate page="player" code={code} />
  if (ended) return <EndedPage reason={ended} onRetry={retry} />
  if (!room || !self) {
    return (
      <Page>
        <ConnectionBanner online={online} />
      </Page>
    )
  }

  const roundId = room.round?.id ?? 0
  const answerDraft = {
    text: answer.round === roundId ? answer.text : '',
    setText: (text: string) => setAnswer({ round: roundId, text }),
  }
  const questionForm = (
    <QuestionForm
      draft={{ text: question, setText: setQuestion }}
      left={self.questionsLeft}
      online={online}
      send={send}
    />
  )

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-4 pt-4 pb-6">
      <ConnectionBanner online={online} />
      <header className="flex items-baseline justify-between gap-3 border-b pb-3 text-sm">
        <span className="min-w-0 font-bold break-words">{self.name}</span>
        <span className="shrink-0 tabular-nums">合計 {self.score}点</span>
      </header>
      <PhaseView
        room={room}
        self={self}
        likes={likes}
        deadline={deadline}
        online={online}
        send={send}
        answerDraft={answerDraft}
        questionForm={questionForm}
      />
      <p className="mt-auto pt-4 text-center text-xs text-balance text-muted-foreground">{DISCLAIMER}</p>
    </main>
  )
}

function PhaseView(props: {
  room: RoomState
  self: SelfState
  likes: number
  deadline: number | null
  online: boolean
  send: SendRequest
  answerDraft: { text: string; setText: (text: string) => void }
  questionForm: ReactNode
}) {
  const { room, self, likes, deadline, online, send, answerDraft, questionForm } = props
  const { round } = room
  // 全体の状態と自分の状態は別々に届くので、ラウンドが食い違う間は自分の状態を使わない
  const mine = self.round?.id === round?.id ? self.round : null

  if (room.phase === 'final') return <FinalView room={room} self={self} />
  if (room.phase === 'lobby' || !round) {
    return (
      <>
        <section role="status" className="flex flex-col gap-2">
          <h1 className="text-2xl font-bold">参加できました</h1>
          <p className="leading-relaxed">
            {room.participantCount < MIN_PLAYERS
              ? `あと${MIN_PLAYERS - room.participantCount}人参加すると始められます。`
              : '司会が質問を選ぶと、ここに回答の入力欄が出ます。'}
            この画面を開いたままお待ちください。
          </p>
          <p>
            参加人数 <span className="text-2xl font-bold tabular-nums">{room.participantCount}</span> / {room.maxParticipants}人
          </p>
        </section>
        {questionForm}
      </>
    )
  }
  if (room.phase === 'result') {
    return (
      <>
        <ResultView room={room} mine={mine} />
        {questionForm}
      </>
    )
  }

  const question = <QuestionMessage text={round.question} />
  if (room.phase === 'question') {
    return (
      <>
        {question}
        <p role="status" className="text-center text-lg">
          まもなく回答が始まります（あと <Countdown deadline={deadline} /> 秒）
        </p>
      </>
    )
  }

  if (room.phase === 'answering') {
    const slotsLeft = room.slots?.left ?? 0
    return (
      <>
        {question}
        <div className="flex items-end justify-between border-y py-2">
          <p>
            残り{' '}
            <span className="text-4xl font-bold">
              <Countdown deadline={deadline} urgent />
            </span>{' '}
            秒
          </p>
          <p>
            AIの枠 あと <span className="text-4xl font-bold tabular-nums">{slotsLeft}</span> 人
          </p>
        </div>
        {mine?.answer ? (
          <>
            <SideBanner side="ai">ほかの人の回答を待っています。</SideBanner>
            <AnswerMessage text={mine.answer.text} label="自分の回答" />
            {questionForm}
          </>
        ) : mine?.side === 'human' ? (
          <>
            <SideBanner side="human">思いついたら、枠が空いている間は回答に戻れます。</SideBanner>
            <Button
              disabled={!online || slotsLeft === 0}
              onClick={() => send('side:set', { round: round.id, side: 'undecided' })}
            >
              思いついたので、回答に戻る
            </Button>
            {questionForm}
          </>
        ) : (
          <AnswerForm round={round.id} draft={answerDraft} online={online} send={send} />
        )}
      </>
    )
  }

  if (room.phase === 'checking') {
    return (
      <>
        {question}
        {mine?.answer ? (
          <>
            <SideBanner side="ai">まもなく発表です。</SideBanner>
            <AnswerMessage text={mine.answer.text} label="自分の回答" />
          </>
        ) : (
          <SideBanner side="human" lead={room.slots?.left === 0 ? 'AIの枠が埋まりました。' : '回答を締め切りました。'}>
            発表が始まったら、面白い回答に「いいね」を押してください。
          </SideBanner>
        )}
        {questionForm}
      </>
    )
  }

  const { presenting } = room
  if (!presenting) return question
  // 大画面で出し終わるまで本文は届かないが、自分の回答だけは本人に見せる
  const text = presenting.text ?? (mine?.answer?.id === presenting.answerId ? mine.answer.text : undefined)
  return (
    <>
      <QuestionMessage text={round.question} compact />
      <div className="flex items-baseline justify-between">
        <h1 className="font-bold">
          {presenting.count}件中 {presenting.position}件目の回答
        </h1>
        <p className="text-like">
          いいね <span className="text-2xl font-bold tabular-nums">{likes}</span>
        </p>
      </div>
      {text === undefined ? (
        <LookAtScreen>
          {mine?.answer ? '回答は、大画面で出し終わってからここに出ます。' : '回答は、大画面で出し終わってからここに出ます。「いいね」は今から押せます。'}
        </LookAtScreen>
      ) : (
        <AnswerMessage text={text} />
      )}
      {mine?.answer ? (
        <SideBanner side="ai">{TURN_TEXT[mine.answer.turn]}</SideBanner>
      ) : (
        <>
          <SideBanner side="human">いちばん推した回答が1位なら1点入ります。</SideBanner>
          {/* 質問や回答が長くてもスクロールせずに押せ、本文が出ても動かないように、いつも画面の下端に置く */}
          <div className="sticky bottom-6 order-last rounded-2xl ring-8 ring-background">
            <LikeButton
              key={presenting.answerId}
              answerId={presenting.answerId}
              received={mine?.likes?.answerId === presenting.answerId ? mine.likes.count : 0}
              online={online}
              closing={presenting.closing}
              send={send}
            />
          </div>
        </>
      )}
    </>
  )
}

const TURN_TEXT = {
  waiting: 'あなたの回答は、まだ発表されていません。',
  now: '今、あなたの回答が発表されています。',
  done: 'あなたの回答は発表されました。',
  withheld: '司会の判断で、あなたの回答は今回は発表されません。',
}

function SideBanner({ side, lead, children }: { side: 'ai' | 'human'; lead?: string; children: ReactNode }) {
  return (
    <section
      role="status"
      className={`flex flex-col gap-1 rounded-xl px-4 py-3 ${side === 'ai' ? 'bg-primary text-primary-foreground' : 'bg-human text-foreground'}`}
    >
      {lead && <p>{lead}</p>}
      <p className="text-2xl font-bold">{side === 'ai' ? 'あなたはAIです' : 'あなたは人間です'}</p>
      <p className="leading-relaxed text-balance">{children}</p>
    </section>
  )
}
