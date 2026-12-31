// 画面とサーバーで共有する通信の型。

/** 仕様 11.1 の段階 */
export type Phase =
  | 'lobby'
  | 'question'
  | 'answering'
  | 'checking'
  | 'presenting'
  | 'result'
  | 'final'

export type Role = 'host' | 'participant' | 'screen'

/** 回答時間中にまだ決まっていない人は undecided */
export type Side = 'undecided' | 'ai' | 'human'

export type ErrorCode =
  | 'invalid_request'
  | 'invalid_name'
  | 'name_taken'
  | 'invalid_text'
  | 'invalid_token'
  | 'room_not_found'
  | 'room_full'
  | 'too_many_rooms'
  | 'too_many_questions'
  | 'question_not_found'
  | 'already_answered'
  | 'not_enough_players'
  /** 操作した時点の画面が古い。二重クリックや、遅れて届いた操作 */
  | 'stale'
  | 'wrong_phase'
  | 'kicked'
  | 'forbidden'
  | 'participant_not_found'
  | 'server_error'

export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: ErrorCode }
export type Ack<T = object> = (result: Result<T>) => void

/** サーバーが接続を終わらせた理由。受け取った画面は自動で再接続しない */
export type SessionEndReason = 'replaced' | 'kicked' | 'room_closed'

export interface JoinRequest {
  code: string
  role: Role
  /** 参加者が初めて参加するときに必要 */
  name?: string
  /** 司会は必須。参加者は、元の参加者として復帰するときに付ける */
  token?: string
}

export type AnswerOutcome = 'accepted' | 'full' | 'closed'

/** close: 回答を締め切る / present: 発表を始める / next: 次の回答へ / result: 結果を出す / skip: 結果発表の演出をとばす / end: ゲームを終える / restart: 新しいゲーム */
export type HostAction = 'close' | 'present' | 'next' | 'result' | 'skip' | 'end' | 'restart'

/** 大画面の効果音の設定。volume は 0〜100 */
export interface SoundSettings {
  muted: boolean
  volume: number
}

/** 全員に送ってよい情報だけを入れる */
export interface RoomState {
  code: string
  phase: Phase
  /** 進行のたびに増える番号。司会の操作に付けて返し、古い操作を見分ける */
  step: number
  participantCount: number
  maxParticipants: number
  /** 名前の一覧は、待機中の大画面にだけ送る */
  participants?: { id: string; name: string }[]
  round?: {
    /** 部屋の中で重ならない番号 */
    id: number
    /** 今のゲームで何ラウンド目か */
    number: number
    question: string
  }
  /** 効果音の設定。大画面にだけ送る */
  sound?: SoundSettings
  /** 質問・回答中の残り時間。端末の時計に頼らないよう、時刻ではなく長さで送る */
  remainingMs?: number
  /** 大画面の演出が始まってからの時間。演出の途中だけ入り、終わるか、とばされると入らなくなる */
  showElapsedMs?: number
  /** AI側の枠。回答中と確認中だけ入る */
  slots?: { total: number; left: number }
  presenting?: PresentingState
  /**
   * 発表した回答。順位の順。空なら発表できる回答がなかった。
   * 大画面より先に分からないよう、参加者と司会には発表の演出が終わってから送る。ranking も同じ
   */
  result?: ResultAnswer[]
  ranking?: { name: string; score: number; rank: number }[]
}

/** 発表中の回答。書いた人が分かる情報は入れない */
export interface PresentingState {
  answerId: string
  /** 大画面で出し終わるまでは、参加者には送らない */
  text?: string
  /** 何番目か（1から） */
  position: number
  count: number
  likes: number
  /** 「結果を出す」が押され、届きかけの「いいね」を待っている */
  closing: boolean
}

export interface ResultAnswer {
  id: string
  text: string
  /** 退出した人なら null */
  author: string | null
  likes: number
  /** 「いいね」が0なら null */
  rank: number | null
  points: number
}

/** 自分の回答の発表がまだか、今か、済んだか。withheld は司会が発表から外したとき */
export type AnswerTurn = 'waiting' | 'now' | 'done' | 'withheld'

export interface SelfState {
  id: string
  name: string
  score: number
  /** あと何問投稿できるか */
  questionsLeft: number
  round: {
    id: number
    side: Side
    answer: { id: string; text: string; turn: AnswerTurn } | null
    /** 発表中の回答に自分が押した数 */
    likes: { answerId: string; count: number } | null
    /** 結果が出るまでは null */
    points: number | null
  } | null
  /** 総合結果のときだけ入る */
  rank: number | null
}

export interface HostState {
  participants: { id: string; name: string; connected: boolean; score: number }[]
  /** 未使用の質問 */
  questions: { id: string; text: string; preset: boolean; author: string | null }[]
  /** 確認中と、結果発表の演出が終わったあとだけ入る。書いた人の名前は結果のときだけ */
  answers?: { id: string; text: string; excluded: boolean; author?: string | null }[]
  /** screens は開いている大画面の数、audible はそのうち音を出せる数 */
  sound: SoundSettings & { screens: number; audible: number }
}

export interface LikeTotal {
  answerId: string
  total: number
}

export interface ClientToServerEvents {
  'room:create': (request: object, ack: Ack<{ code: string; token: string }>) => void
  /** 名前を聞く前に、部屋があるかを確かめる。なければ room_not_found */
  'room:check': (request: { code: string }, ack: Ack) => void
  /** 司会が部屋を作り直したとき、前の部屋の参加者と大画面に room:moved を送る。前の部屋に司会の画面が残っていれば送らない */
  'room:move': (request: { code: string; token: string }, ack: Ack) => void
  /** 参加者には復帰用のトークンを返す */
  'room:join': (request: JoinRequest, ack: Ack<{ token?: string }>) => void
  'question:post': (request: { text: string }, ack: Ack) => void
  /** 「人間側に回る」(human) と、その取り消し (undecided) */
  'side:set': (request: { round: number; side: 'human' | 'undecided' }, ack: Ack) => void
  'answer:submit': (request: { round: number; text: string }, ack: Ack<{ outcome: AnswerOutcome }>) => void
  /** 差分ではなく、その回答に押した合計を送る */
  'like:set': (request: { answerId: string; count: number }, ack?: Ack) => void
  /** 大画面が、音を出せる状態かどうかを知らせる。つなぎ直したときも送る */
  'screen:sound': (request: { enabled: boolean }, ack: Ack) => void
  /** 変える項目だけを送る */
  'host:set-sound': (request: Partial<SoundSettings>, ack: Ack) => void
  'host:kick': (request: { participantId: string }, ack: Ack) => void
  'host:remove-question': (request: { questionId: string }, ack: Ack) => void
  /** 一覧の質問か、自分で入力した質問でラウンドを始める */
  'host:start-round': (
    request: { step: number } & ({ questionId: string } | { text: string }),
    ack: Ack,
  ) => void
  'host:exclude': (request: { answerId: string; excluded: boolean }, ack: Ack) => void
  'host:advance': (request: { step: number; action: HostAction }, ack: Ack) => void
}

export interface ServerToClientEvents {
  'room:state': (state: RoomState) => void
  'self:state': (state: SelfState) => void
  'host:state': (state: HostState) => void
  'like:total': (state: LikeTotal) => void
  'session:end': (reason: SessionEndReason) => void
  'room:moved': () => void
}
