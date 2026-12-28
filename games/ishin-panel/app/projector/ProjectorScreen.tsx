"use client";

import { TEAMS } from "@/shared/constants.mjs";
import { Qr } from "@/app/components/Qr";
import { Board, OfflineBar, RoomGate, rateText, resultText, teamName } from "@/app/components/Shared";
import { playerUrl, useOrigin } from "@/app/lib/browser";
import { useRoom } from "@/app/lib/useRoom";

export function ProjectorScreen({ code }: { code: string }) {
  const { status, online, view } = useRoom("projector", code);
  const origin = useOrigin();
  if (status !== "ready" || !view) return <RoomGate path="/projector" code={code} status={status} />;
  const { phase, round } = view;
  const winners = view.scores.filter((s) => s.rank === 1);

  return (
    <main className="screen">
      <OfflineBar online={online} />
      <header className="flex items-baseline justify-between gap-[2vw]">
        <h1 className="text-[2.4em]">
          {phase === "lobby" ? "以心伝心パネル"
            : phase === "finished" ? `${winners.map((s) => teamName(s.team)).join("・")} ${winners.length > 1 ? "同時優勝！" : "優勝！"}`
            : round?.topic}
        </h1>
        <p className="shrink-0 text-[1.2em] font-bold">
          {round && phase !== "finished" ? (round.number === view.totalRounds ? "最終問題" : `第${round.number}問 / 全${view.totalRounds}問`) : `部屋 ${view.code}`}
        </p>
      </header>
      <div className="screen-main">
        {phase === "lobby" ? (
          <section className="grid min-h-0 grid-cols-2 gap-[1vw]">
            {Array.from({ length: view.teamCount }, (_, team) => (
              <div key={team} className="min-h-0 overflow-hidden rounded-lg bg-white">
                <h2 className={`t${team} team-fill px-[0.7em] py-[0.3em] text-[1.2em]`}>{teamName(team)}</h2>
                <p className="p-[0.7em] font-bold">{view.players.filter((p) => p.team === team).map((p) => p.name).join("、")}</p>
              </div>
            ))}
          </section>
        ) : <Board key={`${round?.id}-${phase}`} view={view} />}
        <aside className="side">
          {phase === "lobby" && (
            <div className="grid min-h-0 justify-items-center gap-[1vh] rounded-lg bg-white p-[1vw]">
              {origin && <Qr value={playerUrl(origin, view.code)} className="h-[48vh] max-w-full" />}
              <p className="text-[2.6em] font-black tracking-widest">{view.code}</p>
              <p className="text-[1.2em] font-bold">参加者 {view.playerCount}人</p>
            </div>
          )}
          {(phase === "answering" || phase === "closed") && (
            <div className="rounded-lg bg-white p-[1.2vw]">
              <p className="text-[1.3em] font-bold">{phase === "closed" ? "締め切りました" : "味方が選びそうな1枚は？"}</p>
              <p className="text-[3.4em] font-black leading-tight">{round?.answeredCount}<span className="text-[0.4em]"> / {view.playerCount}人が回答</span></p>
            </div>
          )}
          {phase === "reveal" && round?.result?.teams.map((r) => (
            <div key={`${round.id}-${r.team}`} className={`result t${r.team} rounded-md border-l-[0.6em] bg-white px-[0.7em] py-[0.35em]`} style={{ borderColor: "var(--team)" }}>
              <p className="flex justify-between gap-2 font-bold"><span>{teamName(r.team)}</span><span className="text-[1.15em] font-black">{resultText(r)}</span></p>
              {r.panel !== null && <p className="font-bold">「{view.words[r.panel]}」 {rateText(r)}</p>}
            </div>
          ))}
          {phase !== "lobby" && (
            <div className="mt-auto grid gap-[0.6vh]">
              {view.scores.map((s) => (
                <p key={s.team} className={`strip t${s.team} team-fill`}>
                  <span>{phase === "finished" && `${s.rank}位 `}{TEAMS[s.team].mark} {TEAMS[s.team].name}</span><span>{s.panels}枚</span>
                </p>
              ))}
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
