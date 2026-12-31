import { useRef, useState } from "react";
import { rememberedName } from "party-kit/client";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { Letter, LETTER, Logo, Mark, SIDES } from "@/app/components/Side";
import { useSecondsLeft } from "@/app/lib/browser";
import { useRoom } from "@/app/lib/party";
import { useSend } from "@/app/lib/useSend";
import { NAME_MAX } from "@/shared/constants.mjs";
import type { PlayerResult, Side, Views } from "@/shared/types";

type View = Views["player"];
type Me = NonNullable<View["me"]>;
type Send = (type: string, payload?: object) => Promise<boolean>;

/** 選び直しを次に送るまでの間。全員に配信されるので間引く。 */
const REST_MS = 350;

export function PlayerScreen({ code }: { code: string }) {
  const { status, online, view, act } = useRoom("player", code);
  const { busy, error, send } = useSend(act);
  if (status !== "ready" || !view) return <RoomGate path="/player" code={code} status={status} />;

  const { me, phase, round } = view;
  return (
    <main className="phone" data-phase={me ? phase : "join"}>
      <OfflineBar online={online} />
      {me && (
        <header className="phone-top">
          <b>{me.name}</b>
          {phase !== "lobby" && <span className="chip" data-alive={me.alive}>{me.alive ? "生存中" : `脱落　読み ${me.points}点`}</span>}
        </header>
      )}
      {!me && <Join disabled={busy || !online} send={send} />}
      {me && phase === "lobby" && (
        <Message title="参加しました" className="wait">
          <p>人数の<b>少ない側</b>だけが生き残ります。</p>
          <p>始まるまで、お待ちください。</p>
          <p className="wait-marks"><Letter side="a" /><Letter side="b" /></p>
        </Message>
      )}
      {me && phase === "question" && round && (
        <Question key={round.id} view={view} me={me} online={online} send={send} />
      )}
      {me && (phase === "closed" || phase === "count") && (
        <Message title={phase === "closed" ? "締め切り！" : "開票中…"} className="opening">
          {me.choice && round
            ? <p className="picked" data-side={me.choice}><Letter side={me.choice} />{round[me.choice].text}</p>
            : <p>{me.alive ? "答えませんでした" : "予想しませんでした"}</p>}
          <p>大画面を見てください</p>
        </Message>
      )}
      {me && phase === "result" && <Result view={view} me={me} />}
      {me && phase === "final" && <Final me={me} />}
      <p className="error phone-error" role="alert">{error}</p>
    </main>
  );
}

function Message({ title, className, children }: { title: string; className: string; children: React.ReactNode }) {
  return <section className={`message ${className}`}><h1>{title}</h1>{children}</section>;
}

function Join({ disabled, send }: { disabled: boolean; send: Send }) {
  const [name, setName] = useState(() => rememberedName(NAME_MAX));
  return (
    <form
      className="join"
      onSubmit={(event) => {
        event.preventDefault();
        void send("join", { name });
      }}
    >
      <h1><Logo /></h1>
      <label>
        ニックネーム（{NAME_MAX}文字まで）
        <input className="field" value={name} maxLength={NAME_MAX} autoComplete="off" onChange={(event) => setName(event.target.value)} />
      </label>
      <button className="btn btn-main" disabled={disabled || !name.trim()}>参加する</button>
    </form>
  );
}

function Question({ view, me, online, send }: { view: View; me: Me; online: boolean; send: Send }) {
  const round = view.round!;
  const seconds = useSecondsLeft(view);
  // 押した瞬間に光らせる。受け付けたかどうかは、サーバーから届いた choice で示す。
  const [sending, setSending] = useState<Side | null>(null);
  const wanted = useRef<Side | null>(null);
  const shown = sending ?? me.choice;

  /** 続けて押されたときは、間をあけて最後の1つだけを送る。 */
  async function choose(side: Side) {
    if (!online || side === shown) return;
    setSending(side);
    const running = wanted.current !== null;
    wanted.current = side;
    if (running) return;
    for (let sent: Side | null = null; sent !== wanted.current; ) {
      sent = wanted.current;
      if (!(await send("choose", { roundId: round.id, side: sent }))) break;
      if (sent === wanted.current) setSending(null);
      await new Promise((resolve) => setTimeout(resolve, REST_MS));
    }
    wanted.current = null;
    setSending(null);
  }

  return (
    <section className="ask" data-guess={!me.alive}>
      <div className="ask-head">
        {me.alive
          ? <p className="ask-rule" data-reversed={round.reversed}>{round.reversed ? "逆転！ 多い側が生き残る" : "少ない側が生き残る"}</p>
          : <p className="ask-rule">予想：<b>少ない</b>のはどっち？</p>}
        <p className="ask-timer" data-hurry={seconds <= 5}><b>{seconds}</b>秒</p>
        <h1>{round.question}</h1>
      </div>
      <div className="ask-buttons">
        {SIDES.map((side) => (
          <button
            key={side}
            className="pick"
            data-side={side}
            data-other={shown !== null && shown !== side}
            aria-pressed={shown === side}
            onClick={() => void choose(side)}
          >
            <Letter side={side} />
            <span className="emoji" aria-hidden="true">{round[side].emoji || <Mark side={side} />}</span>
            <span className="pick-text" data-long={[...round[side].text].length > 6}>{round[side].text}</span>
          </button>
        ))}
      </div>
      <p className="ask-status" role="status" data-done={!sending && me.choice !== null}>
        {sending ? "送信中…" : me.choice ? `✓ ${LETTER[me.choice]}で受付ずみ（変更できます）` : "どちらかを押してください"}
      </p>
    </section>
  );
}

const RESULTS: Record<PlayerResult, [string, string]> = {
  safe: ["生き残り！", "次の問題へ進みます"],
  out: ["脱落…", "次からは、少ない側を予想して「読みの達人」をめざそう"],
  revived: ["復活！", "敗者復活で、次の問題からまた生存者です"],
  hit: ["読み的中！", "読みポイント +1"],
  miss: ["予想ならず", "次の予想で取り返そう"],
  none: ["予想なし", "次の問題から予想できます"],
};

function Result({ view, me }: { view: View; me: Me }) {
  const { kind, none } = view.round!.outcome!;
  const result = me.result!;
  const even = kind !== "split";
  let [title, text] = RESULTS[result];
  if (even && result === "safe") {
    [title, text] = ["セーフ！", kind === "tie" ? "同数なので、脱落なし" : kind === "same" ? "全員が同じ側なので、脱落なし" : "だれも答えなかったので、無効"];
  }
  if (even && result === "miss") [title, text] = ["引き分け", "少ない側がないので、得点なし"];
  if (result === "out" && me.choice === null) text = `答えなかったので脱落（${none}人）。次からは予想で参加できます`;
  if (view.over && result === "safe") text = "最後まで残りました！";
  // 決着したあとに「次の問題」とは言わない。
  if (view.over && result === "out") text = "あと一歩でした！";
  if (view.over && (result === "miss" || result === "none")) text = "読みの達人は、このあと発表します";
  return (
    <section className="flash" data-result={result} key={result}>
      <span className="flash-icon" aria-hidden="true">{{ safe: "🛟", out: "💥", revived: "🔥", hit: "🎯", miss: "💨", none: "👀" }[result]}</span>
      <h1>{title}</h1>
      <p>{text}</p>
      {view.over
        ? <p className="flash-note">決着！　まもなく優勝発表</p>
        : <p className="flash-note">生存者 {view.aliveCount}人</p>}
      {view.nextReversed && <p className="flash-reverse">次は逆転問題<br /><b>多い側</b>が生き残る！</p>}
    </section>
  );
}

function Final({ me }: { me: Me }) {
  return (
    <section className="flash" data-result={me.alive ? "win" : me.master ? "hit" : "none"}>
      <span className="flash-icon" aria-hidden="true">{me.alive ? "🏆" : me.master ? "🔮" : "👏"}</span>
      <h1>{me.alive ? "優勝！" : me.master ? "読みの達人！" : "おつかれさま"}</h1>
      {me.alive && me.master && <p><b>読みの達人</b>もとりました</p>}
      {!me.alive && me.outAt !== null && <p>第{me.outAt}問まで進みました</p>}
      <p className="flash-note">読みポイント {me.points}点</p>
    </section>
  );
}
