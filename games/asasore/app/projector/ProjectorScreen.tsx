import { Qr, playerUrl } from "party-kit/client";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { useRoom } from "@/app/lib/party";
import type { Player } from "@/shared/types";
import { columnsFor, fitText } from "./fit";

const MIN_SLOTS = 10;

/** お題が出るまでの大きな案内。 */
function JoinPanel({ code }: { code: string }) {
  return (
    <section className="h-[34vh] shrink-0 bg-primary-container brutal-border brutal-shadow rounded-xl p-[2vh] flex items-center justify-center gap-[4vw]">
      <Qr value={playerUrl(code)} className="h-full aspect-square shrink-0 brutal-border bg-white" />
      <div className="min-w-0">
        <h1 className="font-bold text-[5.5vh] leading-tight">スマホで読み取って参加</h1>
        <p className="mt-[1vh] text-[3vh] font-bold">部屋コード</p>
        <p className="font-anton text-[13vh] leading-none tracking-widest">{code}</p>
      </div>
    </section>
  );
}

function TopicPanel({ code, topic }: { code: string; topic: string }) {
  return (
    <section className="h-[25vh] shrink-0 flex gap-[2vw]">
      <div className="h-full aspect-square bg-primary-container brutal-border brutal-shadow flex flex-col items-center justify-center shrink-0 rounded-xl">
        <span className="font-space-grotesk font-bold text-[1.8vh] text-on-background tracking-widest uppercase">STARTING LETTER</span>
        <span className="font-anton text-[14vh] leading-none text-on-background mt-[1vh]">{[...topic][0]}</span>
      </div>

      <div className="flex-1 min-w-0 bg-surface brutal-border brutal-shadow rounded-xl relative overflow-hidden flex flex-col justify-center px-[2vw] z-10">
        <span className="font-space-grotesk font-bold text-secondary text-[2.2vh] mb-[0.5vh] tracking-widest truncate shrink-0">
          ROUND 01: THE ULTIMATE MAJORITY VOTE
        </span>
        <h1
          className="font-anton leading-tight text-on-background wrap-anywhere"
          style={{ fontSize: fitText(topic, { width: "(90vw - 50vh)", height: "18vh", max: "7vh", maxLines: 4 }) }}
        >
          {topic}
        </h1>
        <div
          className="absolute right-[-40px] top-[-40px] w-[35vh] h-[35vh] rounded-full border-4 border-on-background bg-primary-container opacity-30 -rotate-12 z-[-1]"
          style={{
            backgroundImage: "repeating-linear-gradient(45deg, transparent, transparent 10px, rgba(27,27,28,0.2) 10px, rgba(27,27,28,0.2) 20px)",
          }}
        />
      </div>

      {/* 途中からでも参加できるように、進行中も出しておく */}
      <aside className="h-full aspect-square bg-white brutal-border brutal-shadow shrink-0 rounded-xl flex flex-col items-center justify-center">
        <Qr value={playerUrl(code)} className="h-[19vh] w-[19vh]" />
        <p className="font-anton text-[3.4vh] leading-none tracking-widest">{code}</p>
      </aside>
    </section>
  );
}

/** 枠の中の文字は、枠の大きさ（cqw / cqh）に合わせる。 */
function PlayerCard({ player }: { player: Player }) {
  return (
    <div className="@container-size min-w-0 min-h-0 bg-white brutal-border brutal-shadow-sm rounded-xl">
      <div className="h-full flex flex-col px-[5cqw] py-[4cqh]">
        <div className="flex-1 min-h-0 flex items-center justify-center">
          {player.status === "thinking" && (
            <span className="font-anton text-[min(14cqw,24cqh)] text-outline animate-pulse tracking-widest">THINKING</span>
          )}
          {player.status === "answered" && (
            <div className="w-[96%] h-[84%] bg-primary-container brutal-border flex items-center justify-center rounded-md transform -rotate-2">
              <span className="font-anton text-[min(13cqw,24cqh)] text-on-primary-container whitespace-nowrap">CARD HIDDEN</span>
            </div>
          )}
          {player.answer !== null && (
            <span
              className="min-w-0 font-sans font-bold text-center wrap-anywhere leading-tight"
              style={{ fontSize: fitText(player.answer, { width: "88cqw", height: "57cqh", max: "30cqh", maxLines: 5 }) }}
            >
              {player.answer}
            </span>
          )}
        </div>
        <div className="h-[30cqh] shrink-0 border-t-[3px] border-on-background pt-[2cqh] flex justify-between items-center gap-[3cqw]">
          <span className="font-anton text-[min(9cqw,13cqh)] leading-tight bg-on-background text-white px-[0.4em] rounded-sm whitespace-nowrap">No.{player.number}</span>
          <span
            className="font-sans font-bold leading-[1.15] text-right wrap-anywhere"
            style={{ fontSize: fitText(player.name, { width: "62cqw", height: "27cqh", max: "17cqh", maxLines: 2 }) }}
          >
            {player.name}
          </span>
        </div>
      </div>
    </div>
  );
}

export function ProjectorScreen({ code }: { code: string }) {
  const { status, online, view } = useRoom("projector", code);
  if (status !== "ready" || !view) return <RoomGate path="/projector" code={code} status={status} />;

  const { topic, players, correctAnswer } = view;
  const emptySlots = Array.from({ length: Math.max(0, MIN_SLOTS - players.length) }, (_, i) => players.length + i + 1);
  // 映したままスクロールしなくても、全員が見えるようにする。
  return (
    <main className="h-screen overflow-hidden bg-background flex flex-col px-[2.5vw] py-[3vh] gap-[2.6vh]">
      <OfflineBar online={online} />
      {topic ? <TopicPanel code={code} topic={topic} /> : <JoinPanel code={code} />}

      {/* 飾りの帯 */}
      <div className="h-[2.4vh] shrink-0 bg-surface brutal-border p-[2px] rounded-sm">
        <div className="h-full bg-error w-full rounded-sm" />
      </div>

      <section
        className="flex-1 min-h-0 grid auto-rows-fr gap-x-[1.2vw] gap-y-[1.8vh]"
        style={{ gridTemplateColumns: `repeat(${columnsFor(players.length)}, minmax(0, 1fr))` }}
      >
        {players.map((player) => <PlayerCard key={player.id} player={player} />)}
        {emptySlots.map((number) => (
          <div key={number} className="min-h-0 bg-surface/50 border-4 border-dashed border-outline-variant flex items-center justify-center rounded-xl opacity-50">
            <span className="font-anton text-[5vh] text-outline-variant">No.{number}</span>
          </div>
        ))}
      </section>

      {correctAnswer !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-primary-container px-[5vw] py-[7vh] rounded-3xl brutal-border shadow-[16px_16px_0px_#1b1b1c] max-w-[90vw] text-center">
            <h2 className="font-space-grotesk font-bold text-[4vh] text-on-primary-container mb-[2vh] tracking-widest uppercase">CORRECT ANSWER</h2>
            <div
              className="font-sans font-bold leading-tight text-on-primary-container wrap-anywhere"
              style={{ fontSize: fitText(correctAnswer, { width: "78vw", height: "56vh", max: "20vh", maxLines: 4 }) }}
            >
              {correctAnswer}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
