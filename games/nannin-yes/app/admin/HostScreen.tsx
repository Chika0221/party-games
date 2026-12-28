"use client";

import { useState } from "react";
import { generationLabel } from "@/app/components/generations";
import { Check, Logo } from "@/app/components/Marks";
import { PLACES } from "@/app/components/places";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { RoundsStepper } from "@/app/components/RoundsStepper";
import { Ruby } from "@/app/components/Ruby";
import { playerUrl, useOrigin } from "@/app/lib/browser";
import { hostKey, readStorage } from "@/app/lib/storage";
import { useRoom } from "@/app/lib/useRoom";
import type { HostView, Phase, Reply } from "@/shared/types";
import { ConfirmButton } from "./ConfirmButton";
import { Participants } from "./Participants";
import { TopicPicker } from "./TopicPicker";

export type Act = (action: { type: string; [key: string]: unknown }) => Promise<Reply<{ topicId?: string }>>;

const PHASE_TITLE: Record<Phase, string> = {
  lobby: "参加受付中",
  answering: "回答受付中",
  closed: "締め切りました",
  reveal_count: "YESの人数を発表中",
  reveal_winners: "ピタリ賞を発表中",
  reveal_generations: "世代別を発表中",
  ranking: "ランキング",
  final_third: "3位を発表中",
  final_second: "2位を発表中",
  finished: "最終結果",
};

const ADVANCE_LABEL: Partial<Record<Phase, string>> = {
  closed: "YESの人数を発表",
  reveal_count: "ピタリ賞を発表",
  reveal_winners: "世代別を発表",
  reveal_generations: "ランキングへ",
  final_third: "次の順位を発表",
  final_second: "優勝を発表",
};

export function HostScreen({ code }: { code: string }) {
  const { status, online, view, call } = useRoom("host", code);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!code || status !== "ready" || !view) return <RoomGate path="/admin" code={code} status={status} />;

  const act: Act = async (action) => {
    setBusy(true);
    const reply = await call("host_action", { room: code, token: readStorage(hostKey(code)), action });
    setBusy(false);
    setError(reply.ok ? "" : reply.message);
    return reply;
  };

  const canPick = view.phase === "lobby" || view.phase === "ranking";
  return (
    <main className="host">
      <OfflineBar online={online} />
      <HostHeader code={code} />
      <div className="host-main">
        <section className="host-now" data-phase={view.phase}>
          <NowPanel view={view} act={act} busy={busy} />
        </section>
        <p className="error" role="alert">
          {error}
        </p>
        {canPick && <TopicPicker view={view} act={act} busy={busy} />}
      </div>
      <Participants view={view} act={act} />
    </main>
  );
}

function HostHeader({ code }: { code: string }) {
  const origin = useOrigin();
  const [copied, setCopied] = useState(false);
  const url = playerUrl(origin, code);
  const isLocal = /^https?:\/\/(localhost|127\.)/.test(origin);
  return (
    <header className="host-header">
      <Logo />
      <p className="host-code">
        部屋コード <b>{code}</b>
      </p>
      <div className="host-links">
        <a className="btn btn-ink" href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/projector?room=${code}`} target="_blank" rel="noreferrer">
          大画面を開く
        </a>
        <button
          className="btn btn-line"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch {
              window.prompt("参加用URL", url);
            }
          }}
        >
          {copied ? <><Check /> コピーしました</> : "参加用URLをコピー"}
        </button>
      </div>
      {isLocal && (
        <p className="host-warning">
          localhost のQRコードはスマホから使えません。「同じ Wi-Fi から」のURLで部屋を作り直してください。
        </p>
      )}
    </header>
  );
}

function NowPanel({ view, act, busy }: { view: HostView; act: Act; busy: boolean }) {
  const { phase, round } = view;
  const nextNumber = view.roundsCompleted + 1;
  const advanceLabel = phase === "reveal_generations" && round?.isFinal ? "最終結果の発表へ" : ADVANCE_LABEL[phase];
  return (
    <>
      <div className="now-head">
        <h1>{PHASE_TITLE[phase]}</h1>
        {round && (
          <span>
            第{round.number}問 / {view.totalRounds}
          </span>
        )}
        {round?.isFinal && <strong className="final-flag">最終問題 得点2倍</strong>}
      </div>
      {round && phase !== "ranking" && (
        <p className="now-topic">
          <Ruby text={round.topicText} />
        </p>
      )}

      {phase === "lobby" && (
        <div className="rounds-row">
          <span className="field-label">問題数</span>
          <RoundsStepper value={view.totalRounds} onChange={(totalRounds) => act({ type: "set_rounds", totalRounds })} />
        </div>
      )}

      {phase === "answering" && (
        <>
          <p className="now-count">
            回答済み <b>{round!.answeredCount}</b> / {view.playerCount}人
          </p>
          <div className="now-actions">
            <button
              className="btn btn-main btn-big"
              disabled={busy || round!.answeredCount === 0}
              onClick={() => act({ type: "close", roundId: round!.id })}
            >
              締め切る
            </button>
            <ConfirmButton
              label="お題を取り消す"
              confirmLabel="本当に取り消す"
              onConfirm={() => act({ type: "cancel", roundId: round!.id })}
            />
          </div>
        </>
      )}

      <RevealSummary view={view} />

      {advanceLabel && (
        <button className="btn btn-main btn-big" disabled={busy} onClick={() => act({ type: "advance", from: phase })}>
          {advanceLabel}
        </button>
      )}

      {phase === "ranking" && (
        <>
          <div className="rounds-row">
            <span className="field-label">問題数</span>
            <RoundsStepper
              value={view.totalRounds}
              min={nextNumber}
              onChange={(totalRounds) => act({ type: "set_rounds", totalRounds })}
            />
            {view.totalRounds > nextNumber && (
              <button
                className="btn btn-line"
                disabled={busy}
                onClick={() => act({ type: "set_rounds", totalRounds: nextNumber })}
              >
                次を最終問題にする
              </button>
            )}
          </div>
          <ConfirmButton
            label="ここで終えて最終結果へ"
            confirmLabel="残りの問題をやめて発表する"
            onConfirm={() => act({ type: "finish" })}
          />
        </>
      )}

      {phase === "finished" && (
        <button className="btn btn-main btn-big" disabled={busy} onClick={() => act({ type: "replay" })}>
          もう一度遊ぶ
        </button>
      )}
    </>
  );
}

/** 大画面に出ている内容を、司会者が読み上げられるように手元にも出す。 */
function RevealSummary({ view }: { view: HostView }) {
  const { yesCount, winners, generations, ranking } = view;
  return (
    <div className="summary">
      {yesCount !== null && view.phase !== "ranking" && (
        <p className="now-count">
          YES <b>{yesCount}</b> / 回答{view.round!.answeredCount}人
        </p>
      )}
      {winners &&
        PLACES.map(({ id, label }) => {
          const rows = winners.filter((winner) => winner.place === id);
          return (
            <p key={id}>
              <b>
                {label}
                {rows[0] && `（+${rows[0].points}点）`}
              </b>{" "}
              {rows.map((row) => `${row.name}（${row.guess}人）`).join("、") || "なし"}
            </p>
          );
        })}
      {generations &&
        (generations.groups?.map((group) => (
          <p key={group.generations.join()}>
            <b>{generationLabel(group.generations)}</b> {group.total}人中{group.yes}人（
            {Math.round((group.yes / group.total) * 100)}%）
          </p>
        )) ?? <p>人数が少ないため非表示</p>)}
      {ranking && (
        <ol className="summary-rank">
          {ranking.slice(0, 10).map((row) => (
            <li key={row.id}>
              {row.rank}位 {row.name} <b>{row.score}点</b>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
