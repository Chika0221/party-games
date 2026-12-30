import { withBase } from "party-kit/client";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { Letter, LETTER, SIDES } from "@/app/components/Side";
import { useSecondsLeft } from "@/app/lib/browser";
import { useRoom } from "@/app/lib/party";
import { useSend } from "@/app/lib/useSend";
import { MAX_QUESTIONS, MIN_PLAYERS } from "@/shared/constants.mjs";
import { TOPICS } from "@/shared/topics.mjs";
import type { Views } from "@/shared/types";
import { ConfirmButton } from "./ConfirmButton";
import { TopicForm, TopicList } from "./TopicPicker";

type View = Views["host"];

export function HostScreen({ code }: { code: string }) {
  const { status, online, view, act } = useRoom("host", code);
  const { busy, error, send } = useSend(act);
  if (status !== "ready" || !view) return <RoomGate path="/admin" code={code} status={status} />;

  const { phase, players, round } = view;
  const disabled = busy || !online;
  const roundId = round?.id;
  const few = phase === "lobby" && players.length < MIN_PLAYERS;
  const canStart = (phase === "lobby" && !few) || (phase === "result" && !view.over);
  const start = (payload: object) => send("start", payload);
  const noTopics = view.usedTopicIds.length >= TOPICS.length;

  return (
    <main className="host">
      <OfflineBar online={online} />
      <header className="host-top">
        <h1>司会者<small>部屋 {code}</small></h1>
        <a className="btn" href={withBase(`/projector?room=${code}`)} target="_blank" rel="noreferrer">大画面を開く</a>
      </header>

      <section className="host-main">
        {phase === "lobby" && (
          <>
            <h2>{few ? `参加者を待っています（あと${MIN_PLAYERS - players.length}人）` : `${players.length}人が参加中`}</h2>
            <p>大画面のQRコードから入ってもらい、そろったら始めます。</p>
          </>
        )}
        {round && phase !== "lobby" && phase !== "final" && <Topic view={view} />}
        {phase === "question" && <Answering view={view} />}
        {(phase === "closed" || phase === "count") && <p className="host-lead">開票中です。結果が出るまでお待ちください。</p>}
        {phase === "result" && <Outcome view={view} />}
        {phase === "final" && (
          <>
            <h2>優勝者を発表しました</h2>
            <p>同じ参加者のまま、もう一度始められます。</p>
          </>
        )}

        {(phase === "lobby" || (phase === "result" && !view.over)) && (
          <button className="btn btn-main btn-big" disabled={disabled || !canStart || noTopics} onClick={() => void start({})}>
            {phase === "lobby" ? "おまかせで1問目を出す" : view.nextReversed ? "おまかせで逆転問題を出す" : "おまかせで次の問題を出す"}
          </button>
        )}
        {noTopics && canStart && <p>お題を出し切りました。その場で作って出してください。</p>}
        {phase === "question" && (
          <>
            <button className="btn btn-main btn-big" disabled={disabled || round!.answeredCount < view.aliveCount} onClick={() => void send("close", { roundId })}>
              {round!.answeredCount < view.aliveCount ? "全員答えたら締め切れます" : "締め切って開票する"}
            </button>
            <ConfirmButton key={roundId} label="この問題をやめる" confirmLabel="回答を捨てて、やめる" disabled={disabled} onConfirm={() => void send("cancel", { roundId })} />
          </>
        )}
        {phase === "result" && view.over && <button className="btn btn-main btn-big" disabled={disabled} onClick={() => void send("finish")}>優勝者を発表する</button>}
        {phase === "final" && <button className="btn btn-main btn-big" disabled={disabled} onClick={() => void send("replay")}>もう一度遊ぶ</button>}
        {view.reviveCount > 0 && (
          <div className="host-revive">
            <p><b>敗者復活</b>（1ゲームに1回）<br />読みポイントの高い順に、最大{view.reviveCount}人が戻ります。</p>
            <ConfirmButton label="復活させる" confirmLabel="1回だけ使う" disabled={disabled} onConfirm={() => void send("revive", { roundId })} />
          </div>
        )}
        <p className="error" role="alert">{error}</p>
      </section>

      {canStart && (
        <>
          <TopicList usedIds={view.usedTopicIds} disabled={disabled} start={start} />
          <TopicForm disabled={disabled} start={start} />
        </>
      )}

      <section className="panel">
        <h2>参加者（{players.length}人{phase !== "lobby" && `・生存 ${view.aliveCount}人`}）</h2>
        <ul className="host-players">
          {players.map((player) => (
            <li key={player.id}>
              <span>
                {player.name}
                {phase !== "lobby" && <small>{player.alive ? "生存" : `脱落・読み${player.points}点`}</small>}
                {!player.online && <small>切断中</small>}
              </span>
              <ConfirmButton label="外す" confirmLabel="外す" disabled={disabled} onConfirm={() => void send("remove", { playerId: player.id })} />
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}

function Topic({ view }: { view: View }) {
  const round = view.round!;
  return (
    <div className="host-topic">
      <p>第{round.number}問 / 最大{MAX_QUESTIONS}問{round.reversed && <b>　逆転問題（多い側が生き残る）</b>}</p>
      <h2>{round.question}</h2>
      <p className="host-sides">
        {SIDES.map((side) => <span key={side} data-side={side}><Letter side={side} />{round[side].emoji} {round[side].text}</span>)}
      </p>
    </div>
  );
}

function Answering({ view }: { view: View }) {
  const seconds = useSecondsLeft(view);
  const { answeredCount, guessedCount, guesserCount } = view.round!;
  return (
    <p className="host-lead">
      残り <b>{seconds}</b>秒　回答 <b>{answeredCount}</b> / {view.aliveCount}人
      {guesserCount > 0 && <>　予想 <b>{guessedCount}</b> / {guesserCount}人</>}
    </p>
  );
}

function Outcome({ view }: { view: View }) {
  const { kind, a, b, none, survive, outCount } = view.round!.outcome!;
  const title = { split: `${LETTER[survive ?? "a"]}が生き残り`, tie: "同数", same: "全員が同じ側", void: "だれも答えず無効" }[kind];
  return (
    <p className="host-lead">
      <b>{title}</b>　A {a}人・B {b}人{none > 0 && `・無回答 ${none}人`}　→　{outCount > 0 ? `${outCount}人が脱落` : "脱落なし"}、生存者 <b>{view.aliveCount}</b>人
      {view.revived.length > 0 && <><br />復活：{view.revived.map((p) => p.name).join("、")}</>}
      {view.nextReversed && <><br /><b>次は逆転問題（多い側が生き残る）</b>です。</>}
      {view.over && <><br /><b>決着です。</b></>}
    </p>
  );
}
