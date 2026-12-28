"use client";

import { useState } from "react";
import { ROUNDS_MAX, ROUNDS_MIN, TEAMS_MAX, TEAMS_MIN, TOPIC_MAX } from "@/shared/constants.mjs";
import { BOARDS } from "@/shared/content.mjs";
import { Board, OfflineBar, RoomGate, rateText, resultText, teamName } from "@/app/components/Shared";
import { hostKey, readStorage } from "@/app/lib/storage";
import { useRoom } from "@/app/lib/useRoom";

const range = (min: number, max: number) => Array.from({ length: max - min + 1 }, (_, i) => min + i);

export function HostScreen({ code }: { code: string }) {
  const { status, online, view, call } = useRoom("host", code);
  const [topic, setTopic] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState<string | null>(null);
  if (status !== "ready" || !view) return <RoomGate path="/admin" code={code} status={status} />;

  async function act(action: object) {
    setBusy(true);
    const reply = await call("host_action", { room: code, token: readStorage(hostKey(code)), action });
    setError(reply.ok ? "" : reply.message);
    setBusy(false);
    return reply.ok;
  }

  const { phase, round, topics } = view;
  const isLast = round !== null && round.number >= view.totalRounds;
  const choosing = phase === "lobby" || (phase === "reveal" && !isLast);

  function randomTopic() {
    const unused = topics.filter((t) => !t.used);
    const pool = unused.length ? unused : topics;
    setTopic(pool[Math.floor(Math.random() * pool.length)].text);
  }

  return (
    <main className="mx-auto grid max-w-3xl gap-4 p-3 pb-10">
      <OfflineBar online={online} />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl">司会者 部屋 {view.code}</h1>
        <a className="btn" href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/projector?room=${view.code}`} target="_blank" rel="noreferrer">大画面を開く</a>
      </header>
      <p className="error" role="alert">{error}</p>

      {phase === "lobby" && (
        <section className="box grid gap-3 sm:grid-cols-3">
          <label className="font-bold">チーム数（変更すると組み直し）
            <select className="field" value={view.teamCount} disabled={busy} onChange={(e) => void act({ type: "configure", teamCount: Number(e.target.value) })}>
              {range(TEAMS_MIN, TEAMS_MAX).map((n) => <option key={n} value={n}>{n}チーム</option>)}
            </select>
          </label>
          <label className="font-bold">問題数
            <select className="field" value={view.totalRounds} disabled={busy} onChange={(e) => void act({ type: "configure", totalRounds: Number(e.target.value) })}>
              {range(ROUNDS_MIN, ROUNDS_MAX).map((n) => <option key={n} value={n}>{n}問</option>)}
            </select>
          </label>
          <label className="font-bold">パネル
            <select className="field" value={view.board} disabled={busy} onChange={(e) => void act({ type: "configure", board: Number(e.target.value) })}>
              {BOARDS.map((b, i) => <option key={b.name} value={i}>{b.name}</option>)}
            </select>
          </label>
        </section>
      )}

      {round && phase !== "finished" && (
        <section className="box grid gap-3">
          <div>
            <p className="font-bold">第{round.number}問 / 全{view.totalRounds}問　回答 {round.answeredCount} / {view.playerCount}人</p>
            <h2 className="text-2xl">{round.topic}</h2>
          </div>
          {phase === "answering" && <button className="btn btn-main btn-big" disabled={busy || round.answeredCount === 0} onClick={() => void act({ type: "close" })}>締め切る</button>}
          {phase === "closed" && <button className="btn btn-main btn-big" disabled={busy} onClick={() => void act({ type: "reveal" })}>結果を発表</button>}
          {round.result?.teams.map((r) => (
            <p key={r.team}><b>{teamName(r.team)} {resultText(r)}</b>{r.panel !== null && `　「${view.words[r.panel]}」 ${rateText(r)}`}</p>
          ))}
          {phase === "reveal" && isLast && <button className="btn btn-main btn-big" disabled={busy} onClick={() => void act({ type: "finish" })}>最終結果へ</button>}
        </section>
      )}

      {choosing && (
        <section className="box grid gap-3">
          <h2 className="text-xl">{phase === "lobby" ? "最初のお題" : "次のお題"}</h2>
          <select className="field" aria-label="内蔵のお題" value={topics.some((t) => t.text === topic) ? topic : ""} onChange={(e) => setTopic(e.target.value)}>
            <option value="">内蔵のお題から選ぶ</option>
            {topics.map((t) => <option key={t.text} value={t.text}>{t.used ? "済 " : ""}{t.text}</option>)}
          </select>
          <input className="field" aria-label="出すお題" placeholder="自由に入力もできます" value={topic} maxLength={TOPIC_MAX} onChange={(e) => setTopic(e.target.value)} />
          <button className="btn" onClick={randomTopic}>おまかせで選ぶ</button>
          <button className="btn btn-main btn-big" disabled={busy || !topic.trim()} onClick={async () => { if (await act({ type: "start", topic })) setTopic(""); }}>このお題を出す</button>
          {phase === "reveal" && <button className="btn" disabled={busy} onClick={() => void act({ type: "finish" })}>ここで終えて最終結果へ</button>}
        </section>
      )}

      {phase === "finished" && (
        <section className="box grid gap-2">
          <h2 className="text-xl">最終結果</h2>
          {view.scores.map((s) => <p key={s.team} className="font-bold">{s.rank}位　{teamName(s.team)}　{s.panels}枚</p>)}
          <button className="btn btn-main" disabled={busy} onClick={() => void act({ type: "restart" })}>同じ参加者でもう一度</button>
        </section>
      )}

      <Board view={view} />

      <section className="box">
        <h2 className="text-xl">参加者 {view.playerCount}人</h2>
        <ul>
          {view.players.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 border-t border-line py-2">
              <span className="min-w-0 flex-1 font-bold">{p.name}{!p.online && "（切断中）"}</span>
              {phase === "lobby" ? (
                <select className="field !w-auto" aria-label={`${p.name}のチーム`} value={p.team} disabled={busy} onChange={(e) => void act({ type: "move", playerId: p.id, team: Number(e.target.value) })}>
                  {range(0, view.teamCount - 1).map((t) => <option key={t} value={t}>{teamName(t)}</option>)}
                </select>
              ) : <span>{teamName(p.team)}</span>}
              <button className="btn" disabled={busy} onClick={() => { if (removing === p.id) void act({ type: "remove", playerId: p.id }); setRemoving(removing === p.id ? null : p.id); }}>
                {removing === p.id ? "本当に外す" : "外す"}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
