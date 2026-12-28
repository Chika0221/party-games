"use client";

import { useState } from "react";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { useRoom } from "@/app/lib/party";
import { useSend } from "@/app/lib/useSend";
import { TOPIC_MAX } from "@/shared/constants.mjs";

export function HostScreen({ code }: { code: string }) {
  const { status, online, view, act } = useRoom("host", code);
  const { busy, error, send } = useSend(act);
  const [topic, setTopic] = useState("");
  if (status !== "ready" || !view) return <RoomGate path="/admin" code={code} status={status} />;

  const { phase, players, round } = view;
  const disabled = busy || !online;
  return (
    <main className="mx-auto grid max-w-2xl gap-4 p-4">
      <OfflineBar online={online} />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl">司会者（部屋 {code}）</h1>
        <a className="btn" href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/projector?room=${code}`} target="_blank" rel="noreferrer">大画面を開く</a>
      </header>

      {phase === "answering" && round ? (
        <section className="box grid gap-3">
          <h2 className="text-xl">{round.topic}</h2>
          <p>{view.playerCount}人中{round.answeredCount}人が回答しました</p>
          <button className="btn btn-main" disabled={disabled || round.answeredCount === 0} onClick={() => void send("reveal")}>
            回答を発表する
          </button>
        </section>
      ) : (
        <form
          className="box grid gap-3"
          onSubmit={async (event) => {
            event.preventDefault();
            if (await send("start", { topic })) setTopic("");
          }}
        >
          <label className="font-bold">
            {round ? "次のお題" : "お題"}（{TOPIC_MAX}文字まで）
            <input className="field" value={topic} maxLength={TOPIC_MAX} autoComplete="off" onChange={(event) => setTopic(event.target.value)} />
          </label>
          <button className="btn btn-main" disabled={disabled || !topic.trim() || players.length === 0}>お題を出す</button>
        </form>
      )}
      <p className="error" role="alert">{error}</p>

      <section className="box">
        <h2 className="text-xl">参加者（{view.playerCount}人）</h2>
        {players.length === 0 && <p>大画面のQRコードから参加してもらってください。</p>}
        <ul className="divide-y divide-line">
          {players.map((player) => (
            <li key={player.id} className="flex items-center justify-between gap-3 py-2">
              <span>
                {player.name}
                {!player.online && "（切断中）"}
                {phase === "answering" && player.answered && "（回答済み）"}
              </span>
              <button className="btn" disabled={disabled} onClick={() => void send("remove", { playerId: player.id })}>外す</button>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
