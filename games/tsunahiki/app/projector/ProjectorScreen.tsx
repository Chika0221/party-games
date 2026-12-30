import { Qr, playerUrl } from "party-kit/client";
import { useEffect, useState } from "react";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { TeamMark, TeamName } from "@/app/components/TeamMark";
import { useRoom } from "@/app/lib/party";
import { GAME_TITLE, TEAM_NAMES, TEAMS } from "@/shared/constants.mjs";
import type { PerTeam, Result, Views } from "@/shared/types";
import { Field } from "./Field";
import { Match } from "./Match";
import { createSound, type Sound } from "./sound";

type View = Views["projector"];

/** 名札の大きさ。人数が多いほど小さくする。 */
const sizeOf = (most: number) => (most <= 6 ? "l" : most <= 12 ? "m" : most <= 20 ? "s" : "xs");

function Lobby({ view, code, counts }: { view: View; code: string; counts: PerTeam<number> }) {
  return (
    <section className="lobby">
      <header>
        <h1>{GAME_TITLE}</h1>
        <p>掛け声に合わせて連打！ {view.target === 1 ? "一本勝負" : "2本先取で優勝"}</p>
      </header>
      <aside className="lobby-join">
        <Qr value={playerUrl(code)} className="lobby-qr" />
        <p>部屋コード<b>{code}</b></p>
      </aside>
      {TEAMS.map((team) => (
        <div key={team} className="lobby-team" data-team={team}>
          <h2><TeamName team={team} /><b>{counts[team]}人</b></h2>
          <ul data-size={sizeOf(Math.max(counts.red, counts.white))}>
            {view.players.filter((p) => p.team === team).map((p) => <li key={p.id}>{p.name}</li>)}
          </ul>
        </div>
      ))}
    </section>
  );
}

function ResultBoard({ result, view }: { result: Result; view: View }) {
  const { winner, crossed, overtime, teams } = result;
  return (
    <section className="board">
      <h1>{winner ? <><TeamMark team={winner} />{TEAM_NAMES[winner]}の勝ち！</> : "引き分け！"}</h1>
      <p>
        {!winner ? "綱はまんなか。この1本をもう一度！" : crossed ? "線まで引ききった！" : overtime ? "延長を制した！" : `時間切れ！印は${TEAM_NAMES[winner]}の側`}
        {winner && view.target > 1 && <strong>赤組 {view.score.red} − {view.score.white} 白組</strong>}
      </p>
      <div className="board-teams">
        {TEAMS.map((team) => (
          <dl key={team} data-team={team}>
            <dt className="board-name"><TeamName team={team} /></dt>
            <div><dt>1人あたり</dt><dd>1秒<b>{teams[team].pace.toFixed(1)}</b>回</dd></div>
            <div><dt>合図ぴったり</dt><dd><b>{teams[team].rate}</b>%</dd></div>
            <div className="board-best">
              <dt>リズム王</dt>
              <dd>{teams[team].best ? <><b>{teams[team].best.name}</b>{teams[team].best.beat}回</> : "なし"}</dd>
            </div>
          </dl>
        ))}
      </div>
    </section>
  );
}

function Scene({ view, code, sound }: { view: View; code: string; sound: Sound | null }) {
  const count = (team: "red" | "white") => view.players.filter((p) => p.team === team).length;
  const counts = { red: count("red"), white: count("white") };
  const { phase, leg, result, champion } = view;
  if (leg) return <Match key={leg.id} view={view} leg={leg} counts={counts} sound={sound} />;
  if (phase === "result" && result) {
    return (
      <>
        <Field counts={counts} pos={result.pos} winner={result.winner} />
        <ResultBoard result={result} view={view} />
      </>
    );
  }
  if (phase === "final" && champion) {
    return (
      <>
        <Field counts={counts} winner={champion} />
        <div className="confetti" aria-hidden="true">{Array.from({ length: 36 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${-((i * 53) % 40) / 10}s` }} />)}</div>
        <section className="final" data-team={champion}>
          <p>優勝</p>
          <h1><TeamMark team={champion} />{TEAM_NAMES[champion]}</h1>
          <p className="final-score">赤組 {view.score.red} − {view.score.white} 白組</p>
        </section>
      </>
    );
  }
  if (phase === "ready") {
    return (
      <>
        <Field counts={counts} />
        <section className="final">
          <p>{view.interrupted ? "この1本をやり直します" : "まもなく始まります"}</p>
          <h1>{view.target === 1 ? "一本勝負" : `${view.legNo}本目`}</h1>
          <p className="final-score">赤組 {view.score.red} − {view.score.white} 白組</p>
        </section>
      </>
    );
  }
  return <Lobby view={view} code={code} counts={counts} />;
}

export function ProjectorScreen({ code }: { code: string }) {
  const { status, online, view } = useRoom("projector", code);
  const [sound, setSound] = useState<Sound | null>(null);
  const phase = view?.phase;
  const won = Boolean(view?.result?.winner);

  useEffect(() => {
    if (phase === "result" && won) sound?.fanfare(false);
    if (phase === "final") sound?.fanfare(true);
  }, [phase, won, sound]);
  useEffect(() => () => sound?.close(), [sound]);

  if (status !== "ready" || !view) return <RoomGate path="/projector" code={code} status={status} />;
  return (
    <main className="stage" data-phase={view.phase}>
      <OfflineBar online={online} />
      <div className="flags" aria-hidden="true">{Array.from({ length: 24 }, (_, i) => <i key={i} />)}</div>
      <Scene view={view} code={code} sound={sound} />
      {!sound && <button className="sound-on" onClick={() => setSound(createSound())}>音を出す</button>}
      {view.phase !== "lobby" && <p className="stage-code">参加は {code}</p>}
    </main>
  );
}
