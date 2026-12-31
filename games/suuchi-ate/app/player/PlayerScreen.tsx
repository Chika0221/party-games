import { useState } from "react";
import { rememberedName } from "party-kit/client";
import { Logo, MeasureTag } from "@/app/components/Marks";
import { NumberForm } from "@/app/components/NumberForm";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { useRoom } from "@/app/lib/party";
import { useRemaining } from "@/app/lib/useRemaining";
import { useSend } from "@/app/lib/useSend";
import { NAME_MAX } from "@/shared/constants.mjs";
import { formatNumber } from "@/shared/number.mjs";
import type { Round, Views } from "@/shared/types";

type Send = (type: string, payload?: object) => Promise<boolean>;
type View = Views["player"];
type Me = NonNullable<View["me"]>;

function JoinForm({ disabled, send }: { disabled: boolean; send: Send }) {
  const [name, setName] = useState(() => rememberedName(NAME_MAX));
  return (
    <form
      className="box grid gap-3"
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

function Timer({ round }: { round: Round }) {
  const seconds = Math.ceil(useRemaining(round, round.remainingMs) / 1000);
  return <span className="timer" data-short={seconds <= 5}>のこり <b>{seconds}</b>秒</span>;
}

function QuestionHead({ round, timer = false }: { round: Round; timer?: boolean }) {
  return (
    <header className="grid gap-1">
      <p className="flex items-center justify-between gap-2 font-bold">
        <span>第{round.number}問{round.isFinal && <b className="final-flag">最終 得点2倍</b>}</span>
        {timer && <Timer round={round} />}
      </p>
      <h1 className="text-xl">{round.question.text}</h1>
    </header>
  );
}

function Poll({ round, me, disabled, send }: { round: Round; me: Me; disabled: boolean; send: Send }) {
  return (
    <>
      <QuestionHead round={round} timer />
      <p className="font-bold">まず、あなたのことを教えてください。</p>
      <div className="grid grid-cols-2 gap-3">
        {[{ yes: true, mark: "○", label: "はい" }, { yes: false, mark: "×", label: "いいえ" }].map(({ yes, mark, label }) => (
          <button key={label} className="btn choice" aria-pressed={me.yes === yes} disabled={disabled} onClick={() => void send("poll", { roundId: round.id, yes })}>
            <span aria-hidden="true">{mark}</span>
            {label}
            <small>{me.yes === yes ? "✓ 受け付けました" : " "}</small>
          </button>
        ))}
      </div>
      <p className="text-soft">だれが何と答えたかは、司会者にも大画面にも出ません。</p>
    </>
  );
}

function Answering({ round, me, disabled, send }: { round: Round; me: Me; disabled: boolean; send: Send }) {
  const { question } = round;
  return (
    <>
      <QuestionHead round={round} timer />
      <p><MeasureTag measure={question.measure} /></p>
      <NumberForm
        limits={{ ...question, positive: question.measure === "ratio" }}
        sent={me.guess}
        disabled={disabled}
        onSend={(value) => send("guess", { roundId: round.id, value })}
      />
      {me.guess !== null && (
        <p className="sent" role="status">✓ <b>{formatNumber(me.guess)}{question.unit}</b> で受け付けました<br /><small>締め切りまで変えられます</small></p>
      )}
    </>
  );
}

const PLACE_TEXT = { 1: "1番近い！", 2: "2番目に近い！", 3: "3番目に近い！", near: "10%以内！" };

function Reveal({ round, me }: { round: Round; me: Me }) {
  const waiting = useRemaining(round, round.answer!.needleMs) > 0;
  const { unit } = round.question;
  const { result } = me;
  if (waiting) return <LookUp round={round} me={me} text="正解は…？ 大画面をごらんください。" />;
  return (
    <>
      <QuestionHead round={round} />
      <p className="answer-card">正解 <b>{formatNumber(round.answer!.value)}<small>{unit}</small></b></p>
      <div className="box text-center" role="status">
        {me.guess === null || !result ? (
          <p className="text-lg font-bold">今回は答えていません</p>
        ) : (
          <>
            <p>あなたの答え <b>{formatNumber(me.guess)}{unit}</b></p>
            <p className="text-2xl font-bold">{result.exact ? "ぴったり！" : result.place ? PLACE_TEXT[result.place] : "次の問題でねらおう！"}</p>
            <p className="points">+{result.points}点</p>
          </>
        )}
        <p>合計 {me.score}点</p>
      </div>
      <p>{round.answer!.note}</p>
    </>
  );
}

function LookUp({ round, me, text }: { round: Round; me: Me; text: string }) {
  return (
    <>
      <QuestionHead round={round} />
      <div className="box grid gap-2 text-center">
        <p>あなたの答え</p>
        <p className="text-3xl font-bold">{me.guess === null ? "なし" : `${formatNumber(me.guess)}${round.question.unit}`}</p>
      </div>
      <p className="font-bold">{text}</p>
    </>
  );
}

function Standing({ view, me }: { view: View; me: Me }) {
  const final = view.phase === "final";
  return (
    <div className="box grid gap-2 text-center">
      <h1 className="text-xl">{final ? "総合結果" : "いまの順位"}</h1>
      <p className="points">{me.rank}<small>位</small></p>
      <p>{view.playerCount}人中・{me.score}点</p>
      {final && me.rank === 1 && me.score > 0 && <p className="text-xl font-bold">優勝おめでとう！</p>}
      <p>{final ? "司会者が「もう一度遊ぶ」を押すと、このまま続けられます。" : "次の問題をお待ちください。"}</p>
    </div>
  );
}

function Scene({ view, me, disabled, send }: { view: View; me: Me; disabled: boolean; send: Send }) {
  const { phase, round } = view;
  if (phase === "lobby") return <p className="box text-lg font-bold" role="status">✓ 参加しました。始まるまでお待ちください。</p>;
  if (phase === "void" || !round) {
    return phase === "final" ? <Standing view={view} me={me} /> : <p className="box font-bold">この問題は数えません。次の問題をお待ちください。</p>;
  }
  // key を変えて、前の問題の入力や残り時間を残さない。
  const key = `${round.id}-${phase}`;
  if (phase === "poll") return <Poll key={key} round={round} me={me} disabled={disabled} send={send} />;
  if (phase === "answering") return <Answering key={key} round={round} me={me} disabled={disabled} send={send} />;
  if (phase === "spread") return <LookUp round={round} me={me} text="締め切りました。大画面で、みんなの答えを見てみましょう。" />;
  if (phase === "reveal") return <Reveal key={key} round={round} me={me} />;
  return <Standing view={view} me={me} />;
}

export function PlayerScreen({ code }: { code: string }) {
  const { status, online, view, act } = useRoom("player", code);
  const { busy, error, send } = useSend(act);
  if (status !== "ready" || !view) return <RoomGate path="/player" code={code} status={status} />;

  const { me } = view;
  const disabled = busy || !online;
  return (
    <main className="mx-auto grid max-w-md content-start gap-3 p-4">
      <OfflineBar online={online} />
      {me ? (
        <>
          <p className="player-bar"><b>{me.name}</b></p>
          <Scene view={view} me={me} disabled={disabled} send={send} />
        </>
      ) : (
        <>
          <Logo as="h1" />
          <p>答えが数になる問題に、勘で答えるゲームです。</p>
          <JoinForm disabled={disabled} send={send} />
        </>
      )}
      <p className="error" role="alert">{error}</p>
    </main>
  );
}
