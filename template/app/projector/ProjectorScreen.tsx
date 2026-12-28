"use client";

import { Qr, playerUrl, useOrigin } from "party-kit/client";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { useRoom } from "@/app/lib/party";
import { GAME_TITLE } from "@/shared/constants.mjs";

export function ProjectorScreen({ code }: { code: string }) {
  const { status, online, view } = useRoom("projector", code);
  const origin = useOrigin();
  if (status !== "ready" || !view) return <RoomGate path="/projector" code={code} status={status} />;

  const { phase, players, round } = view;
  const url = playerUrl(origin, code);
  return (
    <main className="grid h-screen grid-cols-[1fr_auto] gap-[3vw] overflow-hidden p-[3vw] text-[2vw]">
      <OfflineBar online={online} />
      <section className="min-w-0">
        <h1 className="text-[4vw]">{round ? round.topic : GAME_TITLE}</h1>
        {phase === "lobby" && (
          <ul className="mt-[2vw] flex flex-wrap gap-[1vw]">
            {players.map((player) => <li key={player.id} className="box">{player.name}</li>)}
          </ul>
        )}
        {phase === "answering" && round && (
          <p className="mt-[2vw]">{view.playerCount}人中{round.answeredCount}人が回答しました</p>
        )}
        {round?.answers && (
          <ul className="mt-[2vw] flex flex-wrap gap-[1vw]">
            {round.answers.map((answer) => (
              <li key={answer.playerId} className="box">
                <strong>{answer.text}</strong>
                <br />
                {answer.name}
              </li>
            ))}
          </ul>
        )}
      </section>
      <aside className="grid content-start justify-items-center gap-[1vw]">
        {/* origin はブラウザで開くまで分からない。 */}
        {origin && <Qr value={url} className="w-[20vw]" />}
        <p>部屋コード <strong>{code}</strong></p>
      </aside>
    </main>
  );
}
