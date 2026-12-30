import { CountPicker, withBase } from "party-kit/client";
import { useEffect, useState } from "react";
import { CategoryTag, MeasureTag } from "@/app/components/Marks";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { useRoom } from "@/app/lib/party";
import { useRemaining } from "@/app/lib/useRemaining";
import { useSend } from "@/app/lib/useSend";
import { CATEGORIES, EXTEND_MS, MIN_PLAYERS, POLL_MIN, ROUND_PRESETS, ROUNDS_MAX } from "@/shared/constants.mjs";
import { formatNumber } from "@/shared/number.mjs";
import type { Round, Views } from "@/shared/types";
import { CustomForm } from "./CustomForm";
import { QuestionList } from "./QuestionList";

export type Send = (type: string, payload?: object) => Promise<boolean>;
type View = Views["host"];
type Props = { view: View; disabled: boolean; send: Send };

export function HostScreen({ code }: { code: string }) {
  const { status, online, view, act } = useRoom("host", code);
  const { busy, error, send } = useSend(act);
  const phase = view?.phase;
  // 一覧の下の方から問題を出しても、次の主ボタンが見えるように戻す。
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [phase]);
  if (status !== "ready" || !view) return <RoomGate path="/admin" code={code} status={status} />;

  const props = { view, send, disabled: busy || !online };
  return (
    <main className="mx-auto grid max-w-2xl gap-4 p-4">
      <OfflineBar online={online} />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl">司会者（部屋 {code}）</h1>
        <a className="btn" href={withBase(`/projector?room=${code}`)} target="_blank" rel="noreferrer">大画面を開く</a>
      </header>
      {view.list ? <Picking {...props} /> : <Playing key={`${view.round?.id}-${view.phase}`} {...props} />}
      <p className="error" role="alert">{error}</p>
      <Players {...props} />
    </main>
  );
}

/** 次の問題を選ぶ場面。 */
function Picking({ view, disabled, send }: Props) {
  const { phase, playerCount, completed, total } = view;
  const short = completed === 0 && playerCount < MIN_PLAYERS;
  const number = completed + 1;
  const pick = { disabled: disabled || short, send };
  return (
    <>
      {phase === "lobby" && <Settings view={view} disabled={disabled} send={send} />}
      <section className="box grid gap-3">
        {phase === "void" && (
          <p className="font-bold">
            {view.voidReason === "few" ? `自分のことを答えた人が${POLL_MIN}人未満だったので、` : "飛ばしたので、"}この問題は数えません。
          </p>
        )}
        <h2 className="text-xl">第{number}問{number === total && "（最終・得点2倍）"}を出す</h2>
        <button className="btn btn-main btn-big" disabled={pick.disabled} onClick={() => void send("next")}>
          {phase === "lobby" ? "おまかせで始める" : "おまかせで次の問題"}
        </button>
        {short && <p>{MIN_PLAYERS}人そろうと始められます。大画面のQRコードから参加してもらってください。</p>}
        {phase !== "lobby" && <Total view={view} disabled={disabled} send={send} />}
        <details><summary>一覧から選ぶ</summary><QuestionList list={view.list!} players={playerCount} {...pick} /></details>
        <details><summary>自分で問題を作る</summary><CustomForm {...pick} /></details>
        {completed > 0 && (
          <button className="btn btn-quiet" disabled={disabled} onClick={() => window.confirm("残りの問題をやめて、総合結果を出しますか？") && void send("finish")}>
            ここで終わって、総合結果を出す
          </button>
        )}
      </section>
    </>
  );
}

function Total({ view, disabled, send }: Props) {
  return (
    <CountPicker label="問題の数" unit="問" value={view.total} presets={ROUND_PRESETS} min={view.completed + 1} max={ROUNDS_MAX} disabled={disabled} onChange={(total) => void send("set_total", { total })} />
  );
}

function Settings({ view, disabled, send }: Props) {
  const { categories } = view;
  const toggle = (id: string) => (categories.includes(id) ? categories.filter((c) => c !== id) : [...categories, id]);
  return (
    <section className="box grid gap-3">
      <h2 className="text-xl">遊び方</h2>
      <Total view={view} disabled={disabled} send={send} />
      <div className="grid gap-2" role="group" aria-label="おまかせで出す分野">
        <span className="font-bold">おまかせで出す分野</span>
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map(({ id, label, icon }) => {
            const on = categories.includes(id);
            return (
              <button key={id} className="btn" aria-pressed={on} disabled={disabled || (on && categories.length === 1)} onClick={() => void send("set_categories", { categories: toggle(id) })}>
                {icon} {label}
              </button>
            );
          })}
        </div>
        <p className="text-soft">「ここだけの問題」は、会場の人について答えます。{POLL_MIN}人以上で出ます。</p>
      </div>
    </section>
  );
}

function Remaining({ round }: { round: Round }) {
  const seconds = Math.ceil(useRemaining(round, round.remainingMs) / 1000);
  return <span className="timer" data-short={seconds <= 5}>のこり <b>{seconds}</b>秒</span>;
}

/** 問題を出してから、順位を出すまでと、総合結果。 */
function Playing({ view, disabled, send }: Props) {
  const { phase, round, playerCount } = view;
  const [open, setOpen] = useState(false);
  const moving = useRemaining(round, round?.answer?.needleMs ?? null) > 0;
  if (phase === "final") {
    return (
      <section className="box grid gap-3">
        <h2 className="text-xl">総合結果を大画面に出しています</h2>
        <button className="btn btn-main btn-big" disabled={disabled} onClick={() => void send("restart")}>もう一度遊ぶ</button>
        <p>参加者はそのまま、得点だけ0に戻ります。出した問題は、もう出ません。</p>
      </section>
    );
  }
  if (!round) return null;
  const { question } = round;
  const taking = phase === "poll" || phase === "answering";
  const all = round.doneCount >= playerCount;
  return (
    <section className="box grid gap-3">
      <p className="flex flex-wrap items-center gap-2 font-bold">
        第{round.number}問 / {view.total}問 <CategoryTag id={question.category} /> <MeasureTag measure={question.measure} />
      </p>
      <h2 className="text-xl">{question.text}</h2>
      {phase === "poll" && <p>まず、全員が自分のことを答えます。そのあと、割合を予想します。</p>}
      {taking && (
        <p className="flex flex-wrap justify-between gap-2 font-bold">
          <span>{playerCount}人中 {round.doneCount}人が答えました{all && "（全員）"}</span>
          <Remaining round={round} />
        </p>
      )}
      {phase === "spread" && <p>大画面に、みんなの答えが並んでいます。眺めてから正解を発表してください。</p>}
      {taking && (
        <button className="btn btn-main btn-big" disabled={disabled} onClick={() => void send("close")}>
          {phase === "poll" ? "締め切って、割合の予想へ" : "締め切って、答えを並べる"}
        </button>
      )}
      {phase === "spread" && <button className="btn btn-main btn-big" disabled={disabled} onClick={() => void send("reveal")}>正解を発表する</button>}
      {phase === "reveal" && (
        <button className="btn btn-main btn-big" disabled={disabled || moving} onClick={() => void send("ranking")}>
          {moving ? "針が動いています…" : round.isFinal ? "総合結果を出す" : "順位を出す"}
        </button>
      )}
      {phase === "reveal" && !moving && <p>正解は <b>{formatNumber(round.answer!.value)}{question.unit}</b>。{round.answer!.note}</p>}
      {phase !== "reveal" && view.secret !== null && (
        <p className="flex flex-wrap items-center gap-2">
          <button className="btn" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "正解を隠す" : "正解を見る"}</button>
          {open && <b>{formatNumber(view.secret)}{question.unit}</b>}
        </p>
      )}
      {taking && <button className="btn" disabled={disabled} onClick={() => void send("extend")}>{EXTEND_MS / 1000}秒のばす</button>}
      {phase !== "reveal" && (
        <button className="btn btn-quiet" disabled={disabled} onClick={() => window.confirm("この問題を飛ばしますか？ 得点は付きません。") && void send("skip")}>この問題を飛ばす</button>
      )}
    </section>
  );
}

function Players({ view, disabled, send }: Props) {
  const { phase, players } = view;
  const taking = phase === "poll" || phase === "answering";
  return (
    <section className="box">
      <h2 className="text-xl">参加者（{players.length}人）</h2>
      <ul className="divide-y divide-line">
        {players.map((player) => (
          <li key={player.id} className="flex items-center justify-between gap-3 py-2">
            <span>
              <b>{player.name}</b> {phase !== "reveal" && `${player.score}点`}
              {!player.online && "（切断中）"}
              {taking && (player.done ? " ✓ 回答済み" : " …まだ")}
            </span>
            <button className="btn" disabled={disabled} onClick={() => window.confirm(`${player.name}さんを外しますか？`) && void send("remove", { playerId: player.id })}>外す</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
