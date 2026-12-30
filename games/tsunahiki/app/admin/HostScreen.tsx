import { withBase } from "party-kit/client";
import { useState } from "react";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { TeamName } from "@/app/components/TeamMark";
import { useRoom } from "@/app/lib/party";
import { useSend } from "@/app/lib/useSend";
import { TEAM_NAMES, TEAMS } from "@/shared/constants.mjs";
import type { Team, Views } from "@/shared/types";

type View = Views["host"];
type Send = (type: string, payload?: object) => Promise<boolean>;
type Now = { title: string; text: string; main?: { label: string; type: string }; sub?: { label: string; type: string } };

/** いまの場面と、次に押すボタン。 */
function nowOf(view: View): Now {
  const { phase, leg, legNo, target, result, champion, players } = view;
  const name = target === 1 ? "試合" : `${legNo}本目`;
  if (phase === "playing" && leg) {
    return leg.kind === "practice"
      ? { title: "練習中", text: "時間が来ると自動で終わります。", sub: { label: "練習を終える", type: "cancel" } }
      : {
          title: `${name}${leg.overtime ? "の延長" : ""}`,
          text: "時間が来るか、線まで引ききると自動で決着します。",
          sub: { label: "この1本をやり直す", type: "cancel" },
        };
  }
  if (phase === "result" && result) {
    const title = result.winner ? `${TEAM_NAMES[result.winner]}の勝ち` : "引き分け";
    if (champion) return { title, text: "大画面の結果を読み上げたら、優勝を発表します。", main: { label: "優勝を発表する", type: "finish" } };
    return {
      title,
      text: "大画面の結果を読み上げたら、次へ進みます。",
      main: { label: result.winner ? `${legNo + 1}本目を始める` : `${name}をもう一度始める`, type: "start" },
    };
  }
  if (phase === "final" && champion) {
    return { title: `優勝は${TEAM_NAMES[champion]}`, text: "同じ参加者のまま、もう一度遊べます。", main: { label: "もう一度遊ぶ", type: "again" } };
  }
  if (phase === "ready") {
    return { title: `${name}をやり直します`, text: "それまでの得点は残っています。", main: { label: `${name}を始める`, type: "start" } };
  }
  const practice = { label: view.practiced ? "もう一度練習する" : "押す練習をする", type: "practice" };
  if (players.length < 2) {
    return { title: "参加者を待っています", text: "大画面のQRコードから入ってもらいます。2人から遊べます。", sub: players.length ? practice : undefined };
  }
  return {
    title: "始める準備",
    text: view.practiced ? "組分けを確かめて、試合を始めます。" : "初めての人がいたら、先に30秒の練習をします。",
    main: { label: "試合を始める", type: "start" },
    sub: practice,
  };
}

/** 途中の得点が消えるので、押し間違いを1度止める。 */
function ResetButton({ disabled, send }: { disabled: boolean; send: Send }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button className="link" disabled={disabled} onClick={() => setAsking(true)}>最初からやり直す</button>;
  return (
    <span className="ask">
      得点を消して、始める前に戻しますか？
      <button className="btn" onClick={() => setAsking(false)}>やめる</button>
      <button
        className="btn btn-danger"
        disabled={disabled}
        onClick={async () => {
          await send("again");
          setAsking(false);
        }}
      >
        戻す
      </button>
    </span>
  );
}

function TeamList({ team, view, disabled, send }: { team: Team; view: View; disabled: boolean; send: Send }) {
  const members = view.players.filter((p) => p.team === team);
  const away = members.filter((p) => !p.online).length;
  const other = team === "red" ? "white" : "red";
  const movable = ["lobby", "ready", "result"].includes(view.phase);
  return (
    <section className="roster" data-team={team}>
      <h2><TeamName team={team} />{members.length}人{away > 0 && <small>（{away}人が切断中）</small>}</h2>
      <ul>
        {members.map((p) => (
          <li key={p.id}>
            <span>{p.name}{!p.online && <small>（切断中）</small>}</span>
            {movable && (
              <button className="btn-small" disabled={disabled} aria-label={`${p.name}を${TEAM_NAMES[other]}へ移す`} onClick={() => void send("move", { playerId: p.id })}>
                {TEAM_NAMES[other]}へ
              </button>
            )}
            <button className="btn-small" disabled={disabled} aria-label={`${p.name}を外す`} onClick={() => void send("remove", { playerId: p.id })}>外す</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function HostScreen({ code }: { code: string }) {
  const { status, online, view, act } = useRoom("host", code);
  const { busy, error, send } = useSend(act);
  if (status !== "ready" || !view) return <RoomGate path="/admin" code={code} status={status} />;

  const disabled = busy || !online;
  const now = nowOf(view);
  return (
    <main className="host">
      <OfflineBar online={online} />
      <header className="host-head">
        <h1>司会者 <span>部屋 <b>{code}</b></span></h1>
        <a className="btn" href={withBase(`/projector?room=${code}`)} target="_blank" rel="noreferrer">大画面を開く</a>
      </header>

      <section className="host-now">
        {view.phase !== "lobby" && (
          <p className="host-score"><TeamName team="red" /><b>{view.score.red} − {view.score.white}</b><TeamName team="white" /></p>
        )}
        <h2>{now.title}</h2>
        <p>{now.text}</p>
        {view.phase === "lobby" && (
          <fieldset className="format" disabled={disabled}>
            <legend>試合の形</legend>
            {([[2, "3本勝負（2本先取）"], [1, "1本だけ"]] as const).map(([target, label]) => (
              <label key={target}>
                <input type="radio" name="target" checked={view.target === target} onChange={() => void send("setTarget", { target })} />
                <span>{label}</span>
              </label>
            ))}
          </fieldset>
        )}
        <div className="host-actions">
          {now.main && <button className="btn btn-main btn-big" disabled={disabled} onClick={() => void send(now.main!.type)}>{now.main.label}</button>}
          {now.sub && <button className="btn" disabled={disabled} onClick={() => void send(now.sub!.type)}>{now.sub.label}</button>}
        </div>
        <p className="error" role="alert">{error}</p>
      </section>

      <section className="host-teams">
        <header>
          <h2>組分け（{view.players.length}人）</h2>
          {view.phase === "lobby" && <button className="btn" disabled={disabled || view.players.length < 2} onClick={() => void send("shuffle")}>混ぜ直す</button>}
        </header>
        <div>{TEAMS.map((team) => <TeamList key={team} team={team} view={view} disabled={disabled} send={send} />)}</div>
      </section>
      {view.phase !== "lobby" && view.phase !== "final" && <ResetButton disabled={disabled} send={send} />}
    </main>
  );
}
