import { playerUrl, Qr, withBase } from "party-kit/client";
import { useEffect, useRef, type CSSProperties } from "react";
import { Check } from "@/app/components/Check";
import { Countdown } from "@/app/components/Countdown";
import { Logo } from "@/app/components/Logo";
import { Mark } from "@/app/components/Mark";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { EVENT_IDS, screenOf, textOf } from "@/app/events";
import { useLeft } from "@/app/lib/clock";
import { useRoom } from "@/app/lib/party";
import type { EventInfo, Phase, Ranked, Result, Views } from "@/shared/types";
import { enableSound, play, useSoundReady } from "./sound";
import { Spread } from "./Spread";

type View = Views["projector"];
/** この人数までは一覧に全員が載るので、分布は出さない。 */
const LIST_ROWS = 10;
const NAMES_PER_PLACE = 3;

const PHASE_SOUND: Partial<Record<Phase, Parameters<typeof play>[0]>> = { play: "start", result: "result", final: "final" };

/** 場面と完了の人数が変わったときに鳴らす。開き直したときは鳴らさない。 */
function useSounds(view: View | null) {
  const last = useRef<{ phase: Phase; done: number } | null>(null);
  const phase = view?.phase;
  const done = view?.round?.doneCount ?? 0;
  useEffect(() => {
    if (!phase) return;
    const before = last.current;
    last.current = { phase, done };
    if (!before) return;
    if (before.phase !== phase) {
      const sound = PHASE_SOUND[phase];
      if (sound) play(sound);
      if (phase !== "countdown") return;
      play("tick");
      const timers = [1000, 2000].map((ms) => setTimeout(() => play("tick"), ms));
      return () => timers.forEach(clearTimeout);
    }
    if (phase === "play" && done > before.done) play("done");
  }, [phase, done]);
}

export function ProjectorScreen({ code }: { code: string }) {
  const { status, online, view } = useRoom("projector", code);
  useSounds(view);
  if (status !== "ready" || !view) return <RoomGate path="/projector" code={code} status={status} />;

  const { phase, event } = view;
  return (
    <main className="stage" data-phase={phase} style={{ "--tone": event ? screenOf(event.id).tone : undefined } as CSSProperties}>
      <OfflineBar online={online} />
      {phase !== "lobby" && (
        <header className="stage-bar">
          <Logo />
          {event && <p>第{event.number}種目 / {event.total}</p>}
          {event?.double && phase !== "standings" && <p><strong>得点2倍</strong></p>}
          <SoundButton />
          <p className="stage-code">参加コード <b>{code}</b></p>
        </header>
      )}
      <Scene view={view} code={code} />
    </main>
  );
}

function SoundButton() {
  if (useSoundReady()) return null;
  return <button className="btn sound-on" onClick={enableSound}>音を出す</button>;
}

function Scene({ view, code }: { view: View; code: string }) {
  const { phase, event, result, ranking } = view;
  if (phase === "lobby") return <Lobby view={view} code={code} />;
  if (phase === "intro" && event) return <Intro view={view} event={event} code={code} />;
  if (phase === "countdown") return <section className="screen counting"><Countdown view={view} /></section>;
  if (phase === "play" && event) return <Playing view={view} event={event} />;
  if (phase === "result" && event && result) return <EventResult event={event} result={result} />;
  if (phase === "standings" && ranking) return <Standings ranking={ranking} />;
  if (phase === "final" && ranking) return <Final ranking={ranking} />;
  return null;
}

function Lobby({ view, code }: { view: View; code: string }) {
  const count = view.playerCount;
  return (
    <section className="lobby">
      <div className="lobby-title">
        <div><Logo as="h1" /><SoundButton /></div>
        <ul>{EVENT_IDS.map((id) => <li key={id}><Mark id={id} />{textOf({ id, shade: view.shade }).title}</li>)}</ul>
      </div>
      <div className="lobby-join">
        <Qr value={playerUrl(code)} className="lobby-qr" />
        <p>スマホで読み取って参加</p>
        <p className="lobby-code">部屋コード<b>{code}</b></p>
        <p className="lobby-url">{window.location.host + withBase("")}</p>
      </div>
      <div className="screen lobby-players">
        <p><b>{count}</b>人が参加中</p>
        <NameTags names={view.players.map((player) => player.name)} />
      </div>
    </section>
  );
}

/** 名札の枠に入る文字の量。文字の大きさ1（横幅の1%）のとき。 */
const TAG_ROOM = 780;
const TAG_MIN = 1.35;
const TAG_MAX = 3.8;
/** 名札の余白を、文字の数に直したもの。 */
const TAG_PADDING = 1.8;

/** 人数と名前の長さに合わせて大きさを変える。入りきらないときは、新しく来た人を残す。 */
function NameTags({ names }: { names: string[] }) {
  const newest = [...names].reverse();
  const widths = newest.map((name) => [...name].length + TAG_PADDING);
  const total = widths.reduce((sum, width) => sum + width, 0);
  const size = Math.min(TAG_MAX, Math.max(TAG_MIN, Math.sqrt(TAG_ROOM / Math.max(1, total))));
  const room = TAG_ROOM / size ** 2;
  let count = 0;
  for (let used = 0; count < newest.length; count++) {
    used += widths[count];
    if (used > room + 0.01) break;
  }
  const shown = newest.slice(0, count);
  return (
    <ul className="tags" style={{ "--tag": size } as CSSProperties}>
      {shown.map((name) => <li key={name}>{name}</li>)}
      {names.length > shown.length && <li>ほか{names.length - shown.length}人</li>}
    </ul>
  );
}

function Intro({ view, event, code }: { view: View; event: EventInfo; code: string }) {
  const { Picture } = screenOf(event.id);
  const { title, steps } = textOf(event);
  return (
    <section className="screen intro">
      <Picture />
      <div>
        <h1 className="event-title"><Mark id={event.id} />{title}</h1>
        <ol className="how">{steps.map((step) => <li key={step}>{step}</li>)}</ol>
      </div>
      <p className="intro-ready">準備OK <b>{view.readyCount}</b> / {view.playerCount}人</p>
      <div className="intro-join"><Qr value={playerUrl(code)} /><p>いまなら<br />まだ参加できます</p></div>
    </section>
  );
}

function Playing({ view, event }: { view: View; event: EventInfo }) {
  const { Picture, hideClock } = screenOf(event.id);
  const { doneCount, entrantCount } = view.round!;
  return (
    <section className="screen playing">
      <Picture />
      <div className="playing-side">
        <h1 className="event-title"><Mark id={event.id} />{textOf(event).title}</h1>
        <p className="playing-count"><b>{doneCount}</b>人が完了</p>
        {hideClock ? <p className="playing-clock">時計はひみつ</p> : <Clock view={view} />}
      </div>
      <ul className="lamps" aria-label={`${entrantCount}人中${doneCount}人が完了`}>
        {Array.from({ length: entrantCount }, (_, i) => <li key={i} data-on={i < doneCount}>{i < doneCount && <Check />}</li>)}
      </ul>
    </section>
  );
}

function Clock({ view }: { view: View }) {
  const left = useLeft(view);
  return <p className="playing-clock">あと<b>{Math.ceil(left / 1000)}</b>秒</p>;
}

function EventResult({ event, result }: { event: EventInfo; result: Result }) {
  const { Meter, axis } = screenOf(event.id);
  const { rows, recordCount, absentCount, award } = result;
  const crowded = recordCount > LIST_ROWS;
  return (
    <section className="screen result" data-crowded={crowded}>
      <h1 className="event-title"><Mark id={event.id} />{textOf(event).title}の結果</h1>
      {rows.length === 0 && <p className="empty">記録のある人がいませんでした</p>}
      <ol className="rows" data-size={rows.length > 7 ? "s" : rows.length > 4 ? "m" : "l"}>
        {rows.map((row) => (
          <li key={row.id} data-rank={row.rank}>
            <span className="rank">{row.rank}<small>位</small></span>
            <span className="name">{row.name}</span>
            <Meter record={row.record} answer={result.answer} />
            <b className="record">{row.text}</b>
            <span className="gain">+{row.points}</span>
          </li>
        ))}
      </ol>
      <div className="result-side">
        {award && (
          <p className="award"><span>{award.title}</span><b>{award.name}</b><span>{award.text}</span></p>
        )}
        {crowded && <Spread plots={result.plots} axis={axis} />}
        {absentCount > 0 && <p className="absent">記録なし {absentCount}人</p>}
      </div>
    </section>
  );
}

function Standings({ ranking }: { ranking: Ranked[] }) {
  const rows = ranking.slice(0, LIST_ROWS);
  const top = Math.max(1, ranking[0]?.total ?? 1);
  const rest = ranking.length - rows.length;
  return (
    <section className="screen result standings">
      <h1>ここまでの総合順位{rest > 0 && <small>ほか{rest}人は、スマホで見られます</small>}</h1>
      <ol className="rows" data-size={rows.length > 7 ? "s" : rows.length > 4 ? "m" : "l"}>
        {rows.map((row) => (
          <li key={row.id} data-rank={row.rank}>
            <span className="rank">{row.rank}<small>位</small></span>
            <span className="name">{row.name}</span>
            <span className="bar" aria-hidden="true"><i style={{ left: 0, width: `${(row.total / top) * 100}%` }} /></span>
            <b className="record">{row.total}点</b>
            <span className="gain">+{row.gained}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** 3位、2位、1位の順に、時間をずらして出す。 */
function Final({ ranking }: { ranking: Ranked[] }) {
  const others = ranking.filter((row) => row.rank > 3).slice(0, 7);
  return (
    <section className="screen final">
      <h1>最終結果</h1>
      <div className="podium">
        {[2, 1, 3].map((rank) => {
          const rows = ranking.filter((row) => row.rank === rank);
          if (rows.length === 0) return <div key={rank} data-place={rank} data-empty="true" />;
          const shown = rows.length > NAMES_PER_PLACE ? NAMES_PER_PLACE - 1 : rows.length;
          return (
            <div key={rank} data-place={rank}>
              <ul data-many={rows.length > 1}>
                {rows.slice(0, shown).map((row) => <li key={row.id}>{row.name}</li>)}
                {rows.length > shown && <li>ほか{rows.length - shown}人</li>}
              </ul>
              <p><b>{rank}<small>位</small></b>{rows[0].total}点</p>
            </div>
          );
        })}
      </div>
      {others.length > 0 && (
        <ol className="others">
          {others.map((row) => <li key={row.id}><b>{row.rank}位</b><span>{row.name}</span><span>{row.total}点</span></li>)}
        </ol>
      )}
    </section>
  );
}
