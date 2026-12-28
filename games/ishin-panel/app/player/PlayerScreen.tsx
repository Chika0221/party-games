"use client";

import { useState } from "react";
import { NAME_MAX } from "@/shared/constants.mjs";
import { Board, OfflineBar, RoomGate, rateText, resultText, teamName } from "@/app/components/Shared";
import { useRoom } from "@/app/lib/useRoom";

export function PlayerScreen({ code }: { code: string }) {
  const { status, online, view, call } = useRoom("player", code);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (status !== "ready" || !view) return <RoomGate path="/player" code={code} status={status} />;

  async function send(event: string, payload: object) {
    setBusy(true);
    const reply = await call(event, payload);
    setError(reply.ok ? "" : reply.message);
    setBusy(false);
  }

  const { me, round, phase } = view;
  if (!me) {
    return (
      <main className="mx-auto grid max-w-md gap-4 p-4 pt-10">
        <OfflineBar online={online} />
        <h1 className="text-3xl">以心伝心パネル</h1>
        {phase === "finished" ? <p>このゲームは終わりました。</p> : (
          <form className="box grid gap-3" onSubmit={(e) => { e.preventDefault(); void send("join", { name }); }}>
            <label className="font-bold">
              ニックネーム（{NAME_MAX}文字まで）
              <input className="field" value={name} maxLength={NAME_MAX} autoComplete="off" onChange={(e) => setName(e.target.value)} />
            </label>
            <button className="btn btn-main btn-big" disabled={busy || !name.trim()}>参加する</button>
          </form>
        )}
        <p className="error" role="alert">{error}</p>
      </main>
    );
  }

  const mine = round?.result?.teams[me.team];
  const score = view.scores.find((s) => s.team === me.team);
  return (
    <main className="mx-auto grid max-w-xl gap-3 p-2 pb-8">
      <OfflineBar online={online} />
      <header className={`t${me.team} team-fill flex flex-wrap justify-between gap-x-3 rounded-md px-3 py-2 font-bold`}>
        <span>{teamName(me.team)}</span>
        <span>{me.name}</span>
      </header>
      {phase === "lobby" && (
        <section className="box">
          <h1 className="text-2xl">参加しました</h1>
          <p>お題を見て、味方が選びそうなパネルを1枚選びます。敵と同じパネルなら、一致率が高いチームのものです。</p>
          <p className="mt-2 font-bold">始まるまで、同じチームの人を探しておいてください。</p>
        </section>
      )}
      {round && phase !== "finished" && (
        <section className="px-1">
          <p className="font-bold">第{round.number}問 / 全{view.totalRounds}問</p>
          <h1 className="text-2xl">{round.topic}</h1>
        </section>
      )}
      {phase === "reveal" && mine && (
        <section className="box">
          <h2 className="text-xl">{resultText(mine)}</h2>
          {mine.panel !== null && <p>「{view.words[mine.panel]}」 {rateText(mine)}</p>}
        </section>
      )}
      {phase === "finished" && score && (
        <section className="box">
          <h1 className="text-3xl">{score.rank === 1 ? "優勝！" : `${score.rank}位`}</h1>
          <p>{score.panels}枚獲得</p>
        </section>
      )}
      <Board
        view={view}
        picked={phase === "finished" ? null : me.pick}
        onPick={phase === "answering" ? (panel) => void send("answer", { roundId: round?.id, panel }) : undefined}
        disabled={busy || !online}
      />
      {phase === "answering" && (
        <p className="text-center font-bold" role="status">
          {me.pick === null ? "1枚選んでください" : `「${view.words[me.pick]}」を選択中（変更できます）`}
        </p>
      )}
      {phase === "closed" && <p className="text-center font-bold">締め切りました。大画面に注目！</p>}
      <p className="error" role="alert">{error}</p>
    </main>
  );
}
