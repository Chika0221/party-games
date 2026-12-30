import { withBase } from "party-kit/client";
import { useState, type CSSProperties } from "react";
import { Check } from "@/app/components/Check";
import { ConfirmButton } from "@/app/components/ConfirmButton";
import { Logo } from "@/app/components/Logo";
import { Mark } from "@/app/components/Mark";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { screenOf, textOf } from "@/app/events";
import { useLeft } from "@/app/lib/clock";
import { useRoom } from "@/app/lib/party";
import { useSend } from "@/app/lib/useSend";
import { MIN_PLAYERS } from "@/shared/constants.mjs";
import type { EventInfo, HostPlayer, Views } from "@/shared/types";
import { EventPicker, pickRandom } from "./EventPicker";

type HostView = Views["host"];
type StepProps = { view: HostView; event: EventInfo; disabled: boolean; send: (type: string, payload?: object) => Promise<boolean> };

export function HostScreen({ code }: { code: string }) {
  const { status, online, view, act } = useRoom("host", code);
  const { busy, error, send } = useSend(act);
  if (status !== "ready" || !view) return <RoomGate path="/admin" code={code} status={status} />;

  const { phase, event } = view;
  const disabled = busy || !online;
  return (
    <main className="host" style={{ "--tone": event ? screenOf(event.id).tone : undefined } as CSSProperties}>
      <OfflineBar online={online} />
      <header className="host-head">
        <Logo />
        <p>司会 部屋 <b>{code}</b></p>
        <a className="btn" href={withBase(`/projector?room=${code}`)} target="_blank" rel="noreferrer">大画面を開く</a>
      </header>

      <section className="host-card">
        {phase === "lobby" && <Lobby view={view} disabled={disabled} send={send} />}
        {event && <Step view={view} event={event} disabled={disabled} send={send} />}
        {phase === "final" && (
          <>
            <h1>最終結果</h1>
            <p>大画面で3位から順に発表しています。</p>
            <button className="btn btn-main btn-big" disabled={disabled} onClick={() => void send("reset")}>もう一度遊ぶ</button>
          </>
        )}
        <p className="error" role="alert">{error}</p>
      </section>

      <Players view={view} disabled={disabled} onRemove={(playerId) => void send("remove", { playerId })} />
      {phase !== "lobby" && phase !== "final" && (
        <p>
          <ConfirmButton label="途中でやめて最初に戻る" question="得点が消えます。" yes="最初に戻る" disabled={disabled} onConfirm={() => void send("reset")} />
        </p>
      )}
    </main>
  );
}

function ShadeSwitch({ shade, disabled, send }: { shade: boolean; disabled: boolean; send: StepProps["send"] }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={shade} disabled={disabled} onChange={(event) => void send("shade", { on: event.target.checked })} />
      <span><b>色合わせを「濃さ合わせ」にする</b><br />色の見え方に差がある人がいるときに。灰色の明るさだけで競います</span>
    </label>
  );
}

function Lobby({ view, disabled, send }: Omit<StepProps, "event">) {
  const [picked, setPicked] = useState(() => pickRandom(3));
  const short = MIN_PLAYERS - view.playerCount;
  return (
    <>
      <h1>種目を選ぶ</h1>
      <EventPicker picked={picked} shade={view.shade} onChange={setPicked} />
      <ShadeSwitch shade={view.shade} disabled={disabled} send={send} />
      <button className="btn btn-main btn-big" disabled={disabled || short > 0 || picked.length === 0} onClick={() => void send("start", { events: picked })}>
        {short > 0 ? `あと${short}人で始められます` : picked.length === 0 ? "種目を選んでください" : `この${picked.length}種目で始める`}
      </button>
      <p className="note">最後の種目は得点が2倍です。</p>
    </>
  );
}

/** 今の場面で、次に押すボタンを1つだけ大きく出す。 */
function Step({ view, event, disabled, send }: StepProps) {
  const { phase, round, result, ranking } = view;
  const last = event.number === event.total;
  return (
    <>
      <p className="host-number">第{event.number}種目 / {event.total}{event.double && <strong>得点2倍</strong>}</p>
      {phase === "standings" ? <h1>ここまでの総合順位</h1> : (
        <h1 className="event-title"><Mark id={event.id} />{textOf(event).title}</h1>
      )}

      {phase === "intro" && (
        <>
          <p className="host-count"><b>{view.readyCount}</b> / {view.playerCount}人が準備OK</p>
          <button className="btn btn-main btn-big" disabled={disabled || view.playerCount === 0} onClick={() => void send("go")}>競技を始める</button>
          {event.id === "iro" && <ShadeSwitch shade={view.shade} disabled={disabled} send={send} />}
          <button className="btn justify-self-start" disabled={disabled} onClick={() => void send("skip")}>この種目を飛ばす</button>
        </>
      )}
      {phase === "countdown" && <p className="host-count">まもなく始まります…</p>}
      {phase === "play" && round && (
        <>
          <Progress view={view} />
          <button className="btn btn-main btn-big" disabled={disabled} onClick={() => void send("close")}>
            {round.doneCount >= round.entrantCount ? "結果を見る" : "締め切って結果を見る"}
          </button>
          <p className="note">時間がくると、自動で締め切ります。</p>
        </>
      )}
      {phase === "result" && result && (
        <>
          <ol className="host-top">
            {result.rows.slice(0, 3).map((row) => <li key={row.id}><b>{row.rank}位</b><span>{row.name}</span><span>{row.text}</span></li>)}
          </ol>
          {result.recordCount === 0 && <p>記録のある人がいません。</p>}
          <button className="btn btn-main btn-big" disabled={disabled} onClick={() => void send(last ? "final" : "standings")}>
            {last ? "最終結果を発表する" : "総合順位を見る"}
          </button>
          <span>
            <ConfirmButton label="この種目をやり直す" question="この種目の得点を消します。" yes="やり直す" disabled={disabled} onConfirm={() => void send("redo")} />
          </span>
        </>
      )}
      {phase === "standings" && ranking && (
        <>
          <ol className="host-top">
            {ranking.slice(0, 3).map((row) => <li key={row.id}><b>{row.rank}位</b><span>{row.name}</span><span>{row.total}点</span></li>)}
          </ol>
          <button className="btn btn-main btn-big" disabled={disabled} onClick={() => void send("next")}>次の種目へ</button>
        </>
      )}
    </>
  );
}

function Progress({ view }: { view: HostView }) {
  const left = useLeft(view);
  const { doneCount, entrantCount } = view.round!;
  const all = doneCount >= entrantCount;
  return (
    <p className="host-count" role="status" data-all={all}>
      {all ? <><Check /><b>全員完了！</b></> : <><b>{doneCount}</b> / {entrantCount}人が完了（あと{Math.ceil(left / 1000)}秒）</>}
    </p>
  );
}

function stateOf(phase: HostView["phase"], player: HostPlayer) {
  if (phase === "intro" && player.ready) return "準備OK";
  if (phase !== "play" && phase !== "countdown") return "";
  if (player.waiting) return "次の種目から";
  return player.done ? "完了" : phase === "play" ? "競技中" : "";
}

function Players({ view, disabled, onRemove }: { view: HostView; disabled: boolean; onRemove: (id: string) => void }) {
  return (
    <section className="host-card">
      <h2>参加者（{view.playerCount}人）</h2>
      {view.players.length === 0 && <p>大画面のQRコードから参加してもらってください。</p>}
      <ul className="host-players">
        {view.players.map((player) => (
          <li key={player.id}>
            <span><b>{player.name}</b><small>{player.online ? "" : "切断中 "}{stateOf(view.phase, player)}</small></span>
            <ConfirmButton label="外す" question="外しますか？" yes="外す" disabled={disabled} onConfirm={() => onRemove(player.id)} />
          </li>
        ))}
      </ul>
    </section>
  );
}
