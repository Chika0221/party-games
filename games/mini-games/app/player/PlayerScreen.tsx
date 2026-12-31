import { useState, type CSSProperties } from "react";
import { rememberedName } from "party-kit/client";
import { Check } from "@/app/components/Check";
import { Countdown } from "@/app/components/Countdown";
import { Logo } from "@/app/components/Logo";
import { Mark } from "@/app/components/Mark";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { screenOf, textOf } from "@/app/events";
import { useRoom } from "@/app/lib/party";
import { useSend } from "@/app/lib/useSend";
import { PlayArea } from "@/app/play/PlayArea";
import { NAME_MAX } from "@/shared/constants.mjs";
import type { EventInfo, Me } from "@/shared/types";

function JoinForm({ disabled, error, onSend }: { disabled: boolean; error: string; onSend: (name: string) => void }) {
  const [name, setName] = useState(() => rememberedName(NAME_MAX));
  return (
    <form
      className="phone-card"
      onSubmit={(event) => {
        event.preventDefault();
        onSend(name);
      }}
    >
      <Logo as="h1" />
      <label className="font-bold">
        ニックネーム（{NAME_MAX}文字まで）
        <input className="field" value={name} maxLength={NAME_MAX} autoComplete="off" onChange={(event) => setName(event.target.value)} />
      </label>
      <button className="btn btn-main btn-big" disabled={disabled || !name.trim()}>参加する</button>
      <p className="error" role="alert">{error}</p>
    </form>
  );
}

export function PlayerScreen({ code }: { code: string }) {
  const { status, online, view, act } = useRoom("player", code);
  const { busy, error, send } = useSend(act);
  if (status !== "ready" || !view) return <RoomGate path="/player" code={code} status={status} />;

  const { me, phase, event, round, leftMs } = view;
  const disabled = busy || !online;
  const tone = event ? screenOf(event.id).tone : undefined;
  return (
    <main className="phone" style={{ "--tone": tone } as CSSProperties}>
      <OfflineBar online={online} />
      {me && <p className="phone-name"><b>{me.name}</b>{me.total !== null && phase !== "lobby" && <span>{me.total}点</span>}</p>}
      {!me && <JoinForm disabled={disabled} error={error} onSend={(name) => void send("join", { name })} />}
      {me && phase === "lobby" && (
        <section className="phone-card">
          <Logo as="h1" />
          <p className="big">参加しました！</p>
          <p>司会の人が始めるまで、待っていてください。</p>
        </section>
      )}
      {me && phase === "intro" && event && (
        <Intro event={event} ready={me.ready} disabled={disabled} error={error} onReady={() => void send("ready")} />
      )}
      {me && phase === "countdown" && (me.entrant ? <Countdown view={view} /> : <Waiting />)}
      {me && phase === "play" && event && round && leftMs !== null && (
        me.entrant ? (
          <PlayArea key={round.id} code={code} roundId={round.id} event={event} problem={view.problem} leftMs={leftMs} online={online} me={me} act={act} />
        ) : <Waiting />
      )}
      {me?.result && event && <MyResult event={event} result={me.result} />}
      {me && phase === "standings" && (
        <section className="phone-card done">
          <p>いまの順位</p>
          <h1 className="huge">{me.rank}<small>位</small></h1>
          <p className="big">合計 {me.total}点</p>
        </section>
      )}
      {me && phase === "final" && (
        <section className="phone-card done">
          {me.rank === null ? <h1>大画面で発表中！</h1> : (
            <>
              <p>最終結果</p>
              <h1 className="huge">{me.rank}<small>位</small></h1>
              <p className="big">合計 {me.total}点</p>
              <p>{me.rank === 1 ? "優勝おめでとう！" : me.rank <= 3 ? "表彰台です。おめでとう！" : "おつかれさまでした！"}</p>
            </>
          )}
        </section>
      )}
    </main>
  );
}

const Waiting = () => (
  <section className="phone-card done">
    <h1>いま競技中です</h1>
    <p>次の種目から参加できます。</p>
  </section>
);

function Intro({ event, ready, disabled, error, onReady }: {
  event: EventInfo; ready: boolean; disabled: boolean; error: string; onReady: () => void;
}) {
  const { Picture } = screenOf(event.id);
  const { title, steps } = textOf(event);
  return (
    <section className="phone-card">
      <p className="phone-number">
        第{event.number}種目
        {event.double && <strong>得点2倍</strong>}
      </p>
      <h1 className="event-title"><Mark id={event.id} />{title}</h1>
      <Picture />
      <ol className="how">{steps.map((step) => <li key={step}>{step}</li>)}</ol>
      {ready ? (
        <p className="ready-done" role="status"><Check />準備OK！ 始まるのを待っています</p>
      ) : (
        <button className="btn btn-main btn-big" disabled={disabled} onClick={onReady}>準備OK</button>
      )}
      <p className="error" role="alert">{error}</p>
    </section>
  );
}

function MyResult({ event, result }: { event: EventInfo; result: NonNullable<Me["result"]> }) {
  const { Meter } = screenOf(event.id);
  if (!result.took) return <section className="phone-card done"><h1>次の種目から参加できます</h1></section>;
  if (result.rank === null) {
    return (
      <section className="phone-card done">
        <h1>記録なし</h1>
        <p>次の種目でがんばろう！</p>
      </section>
    );
  }
  return (
    <section className="phone-card done">
      <h1 className="event-title"><Mark id={event.id} />{textOf(event).title}</h1>
      <p className="huge">{result.rank}<small>位 / {result.of}人</small></p>
      <p className="done-record">{result.text}</p>
      <div className="my-meter"><Meter record={result.record!} answer={result.answer} /></div>
      <p className="big">＋{result.points}点</p>
    </section>
  );
}
