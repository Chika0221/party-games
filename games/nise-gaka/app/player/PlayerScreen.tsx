import { useEffect, useEffectEvent, useRef, useState } from "react";
import { rememberedName } from "party-kit/client";
import { Dab, Forger, GroupBadge, Notice, OUTCOMES, WordText } from "@/app/components/Atelier";
import { Picture } from "@/app/components/Picture";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { useRoom } from "@/app/lib/party";
import { toTime, useClock } from "@/app/lib/useClock";
import { useSend } from "@/app/lib/useSend";
import { GAME_TITLE, GUESS_MAX, LAPS, NAME_MAX } from "@/shared/constants.mjs";
import type { GroupCard, Views } from "@/shared/types";
import { DrawPad } from "./DrawPad";
import { SecretCard, SecretStrip } from "./Secret";

type Send = (type: string, payload?: object) => Promise<boolean>;
type View = Views["player"];
type Me = NonNullable<View["me"]>;
type Round = NonNullable<View["round"]>;
type Props = { view: View; me: Me; group: GroupCard; round: Round; disabled: boolean; send: Send };

const nameOf = (group: GroupCard, id: string | null | undefined) => group.members.find((m) => m.id === id)?.name ?? "";

function JoinForm({ disabled, send }: { disabled: boolean; send: Send }) {
  const [name, setName] = useState(() => rememberedName(NAME_MAX));
  return (
    <form
      className="box"
      onSubmit={(event) => {
        event.preventDefault();
        void send("join", { name });
      }}
    >
      <label className="font-bold">
        ニックネーム（{NAME_MAX}文字まで）
        <input className="field" value={name} maxLength={NAME_MAX} autoComplete="off" onChange={(event) => setName(event.target.value)} />
      </label>
      <button className="btn btn-main btn-big" disabled={disabled || !name.trim()}>参加する</button>
    </form>
  );
}

/** 描く順と、だれがどの色・番号かの一覧。 */
function Painters({ group, me }: { group: GroupCard; me: Me }) {
  return (
    <ol className="painters">
      {group.members.map((m) => (
        <li key={m.id} aria-current={group.turn?.playerId === m.id ? "step" : undefined}>
          <Dab no={m.no} /><span>{m.id === me.id ? "あなた" : m.name}</span>
        </li>
      ))}
    </ol>
  );
}

/** 画面に触ったことがない端末では、振動は断られる。 */
function buzz(pattern: number[]) {
  if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(pattern);
}

function Draw({ me, group, round, disabled, send }: Props) {
  const { turn } = group;
  const mine = turn?.playerId === me.id;
  const next = turn?.nextId === me.id;
  const my = group.members.find((m) => m.id === me.id);
  const strokes = group.strokes ?? [];

  const turnNo = turn?.no;
  useEffect(() => {
    if (turnNo === undefined) return;
    if (mine) buzz([120, 80, 120]);
    else if (next) buzz([60]);
  }, [turnNo, mine, next]);

  if (turn && mine && my) {
    return (
      <DrawPad
        key={turn.no} strokes={strokes} no={my.no} clock={turn.clock} disabled={disabled}
        onDecide={(points) => send("stroke", { roundId: round.id, turn: turn.no, points })}
      />
    );
  }
  return (
    <>
      <div className="frame"><Picture strokes={strokes} tags animate label="自分の組の絵" /></div>
      <p className={next ? "turn-note is-next" : "turn-note"} role="status">
        {!turn && <><b className="ok">✓ 描き終わりました！</b>ほかの組を待っています</>}
        {turn && next && <><b>次は、あなた！</b>いまは{nameOf(group, turn.playerId)}さんの番</>}
        {turn && !next && <><b>{nameOf(group, turn.playerId)}さんが描いています</b>{turn.nextId ? `次は${nameOf(group, turn.nextId)}さん` : "最後の1筆です"}</>}
      </p>
    </>
  );
}

function Vote({ me, group, round, disabled, send }: Props) {
  const picked = group.members.find((m) => m.id === me.vote);
  return (
    <>
      <div className="frame is-small"><Picture strokes={group.strokes ?? []} tags label="自分の組の絵" /></div>
      <h1>ニセ画家は、だれ？</h1>
      <p role="status">{picked ? <><b className="ok">✓ {picked.name}さんに投票しました。</b>まだ変えられます。</> : "あやしい人を1人えらぼう。"}</p>
      <ul className="candidates">
        {group.members.filter((m) => m.id !== me.id).map((member) => (
          <li key={member.id}>
            <button
              className="btn candidate" aria-pressed={member.id === me.vote} disabled={disabled}
              onClick={() => void send("vote", { roundId: round.id, targetId: member.id })}
            >
              <Dab no={member.no} /><span>{member.name}</span>{member.id === me.vote && <i aria-hidden="true">✓</i>}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function Guess({ view, me, round, disabled, send }: Props) {
  const { clock } = view;
  const [text, setText] = useState("");
  const field = useRef<HTMLInputElement>(null);

  // 書きかけのまま時間切れになったら、その言葉で答える。
  const sendRest = useEffectEvent(() => {
    const rest = field.current?.value.trim();
    if (rest) void send("guess", { roundId: round.id, text: rest });
  });
  useEffect(() => {
    if (!clock) return;
    const timer = setTimeout(() => sendRest(), Math.max(0, clock.leftMs - 1200));
    return () => clearTimeout(timer);
  }, [clock]);

  if (me.guess !== null) return <Notice title={`「${me.guess}」で答えました`}><p>当たったかどうかは、大画面で発表します。</p></Notice>;
  return (
    <form
      className="box guess-box"
      onSubmit={(event) => {
        event.preventDefault();
        void send("guess", { roundId: round.id, text });
      }}
    >
      <Forger />
      <h1>見つかった！</h1>
      <p>でも、お題を当てれば逆転できます。ジャンルは「<b>{round.genre}</b>」。</p>
      <label className="font-bold">
        お題は？
        <input ref={field} className="field" value={text} maxLength={GUESS_MAX} autoComplete="off" onChange={(event) => setText(event.target.value)} />
      </label>
      <button className="btn btn-main btn-big" disabled={disabled || !text.trim()}>この言葉で答える（1回だけ）</button>
    </form>
  );
}

function Result({ me, group, round }: Props) {
  const { result } = group;
  const mine = result?.members.find((m) => m.id === me.id);
  if (!result || !mine || !round.word) return null;
  const { icon, title, note } = OUTCOMES[result.outcome];
  return (
    <section className="result-card">
      <div className="result-head">
        <h1><i aria-hidden="true">{icon}</i> {title}</h1>
        <p>{note}</p>
        <p className="big-points"><b>+{mine.points}点</b><span>合計 {me.score}点（{me.rank}位）</span></p>
      </div>
      <div className="frame is-small"><Picture strokes={group.strokes ?? []} tags litNo={result.forger?.no ?? null} label="自分の組の絵" /></div>
      <p className="caption"><small>お題</small><b><WordText word={round.word} max={10} /></b><small>ニセ画家</small><b>{mine.forger ? "あなた" : result.forger?.name ?? "退出しました"}</b></p>
      {result.guess && <p>逆転の答え「{result.guess.text}」… {result.guess.correct ? "○ 正解" : "× はずれ"}</p>}
      <ul className="vote-list">
        {result.members.map((member) => (
          <li key={member.id}>
            <b>{member.name}{member.forger && "（ニセ画家）"}</b>
            <span>{member.votedFor ? `→ ${member.votedFor}に投票` : "投票なし"}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Playing(props: Props) {
  const { view, me, group, round, send } = props;
  const { phase } = view;
  const onSeen = () => {
    if (!me.seen) void send("seen", { roundId: round.id });
  };
  if (phase === "result") return <Result {...props} />;
  if (phase === "show") return <Notice title="大画面をごらんください"><p>みんなの絵を、1組ずつお披露目します。</p></Notice>;
  if (group.drawn) return <Notice title="この組は引き分けです"><p>人が減ったので、この回はおしまいです。次の回をお待ちください。</p></Notice>;
  if (phase === "vote") return <Vote {...props} />;
  if (phase === "guess" && me.canGuess) return <Guess {...props} />;
  if (phase === "guess") {
    return (
      <Notice title={group.found ? "ニセ画家を見つけた！" : "結果発表を待っています"}>
        <p>{group.found ? "いま、逆転に挑戦中です。" : "ほかの組のニセ画家が、逆転に挑戦中です。"}<br /><b>お題を、声に出さないでください。</b></p>
      </Notice>
    );
  }
  if (phase === "judge") return <Notice title="まもなくお披露目"><p>大画面をごらんください。</p></Notice>;
  if (phase === "brief") {
    return (
      <>
        <section className="my-group"><p><GroupBadge index={group.index} />描く順番</p><Painters group={group} me={me} /></section>
        <SecretCard me={me} genre={round.genre} onSeen={onSeen} />
        <p className="hint">この組に1人、お題を知らない<b>ニセ画家</b>がいます。知っていると伝わるように、でも、お題がばれないように描こう。</p>
      </>
    );
  }
  // お絵描きと、話し合い。
  return (
    <>
      <SecretStrip me={me} genre={round.genre} onSeen={onSeen} />
      {phase === "draw" ? <Draw {...props} /> : (
        <>
          <div className="frame"><Picture strokes={group.strokes ?? []} tags label="自分の組の絵" /></div>
          <p className="turn-note"><b>だれの線が、あやしい？</b>お題そのものは、言わないで話そう</p>
        </>
      )}
      <Painters group={group} me={me} />
    </>
  );
}

const LABELS = {
  brief: "お題をたしかめよう", draw: "お絵描き", talk: "話し合い", vote: "投票", guess: "逆転チャンス", judge: "お披露目の前", show: "お披露目", result: "結果",
} as Record<string, string>;

export function PlayerScreen({ code }: { code: string }) {
  const { status, online, view, act } = useRoom("player", code);
  const { busy, error, send } = useSend(act);
  const turn = view?.phase === "draw" ? view.group?.turn : null;
  const clock = useClock(turn?.clock ?? view?.clock ?? null);
  if (status !== "ready" || !view) return <RoomGate path="/player" code={code} status={status} />;

  const { me, phase, round, group } = view;
  const disabled = busy || !online;
  const mine = Boolean(me && turn?.playerId === me.id);
  return (
    <main className={`phone phone-${phase}`}>
      <OfflineBar online={online} />
      {me ? (
        <header className={mine ? "phone-head is-mine" : "phone-head"}>
          <b>{me.name}</b>
          <span>{mine ? "あなたの番！" : LABELS[phase]}{turn && `（${turn.lap}／${LAPS}周目）`}</span>
          {clock && <time className={clock.leftMs <= 5_000 ? "is-short" : ""}>{toTime(clock.leftMs)}</time>}
        </header>
      ) : (
        <>
          <Notice title={GAME_TITLE}><p>1人1筆ずつ、みんなで1枚の絵を描きます。<br />お題を知らない「ニセ画家」は、だれ？</p></Notice>
          <JoinForm disabled={disabled} send={send} />
        </>
      )}
      <p className="error" role="alert">{error}</p>
      {me && phase === "lobby" && (
        <Notice title="参加しました"><p>組が決まるまで、お待ちください。</p>{me.score > 0 && <p>いまの得点は{me.score}点です。</p>}</Notice>
      )}
      {me && phase === "final" && (
        <Notice title={`${me.rank}位でした`}><p className="big-points"><b>{me.score}点</b></p><p>おつかれさまでした。大画面で順位を発表しています。</p></Notice>
      )}
      {me && round && phase !== "final" && !group && (
        <Notice title="次の回から参加できます"><p>この回が終わるまで、近くの組のようすを見てみよう。</p></Notice>
      )}
      {me && round && phase !== "final" && group && (
        // key を回ごとに変えて、前の回の入力を残さない。
        <Playing key={round.id} view={view} me={me} group={group} round={round} disabled={disabled} send={send} />
      )}
    </main>
  );
}
