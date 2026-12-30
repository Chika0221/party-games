import { Qr, playerUrl } from "party-kit/client";
import type { CSSProperties, ReactNode } from "react";
import { Dab, Forger, GroupBadge, Name, OUTCOMES, Palette, WordText } from "@/app/components/Atelier";
import { Picture } from "@/app/components/Picture";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { useRoom } from "@/app/lib/party";
import { toTime, useClock } from "@/app/lib/useClock";
import { GAME_TITLE, LAPS, MIN_PLAYERS } from "@/shared/constants.mjs";
import type { Clock, GroupCard, Round, Standing, Views } from "@/shared/types";
import { ShowStage } from "./ShowStage";
import { useSounds } from "./useSounds";

/** 組の数 → 横に並べる数。12組でも3段に収める。 */
const columnsFor = (count: number) => (count <= 3 ? count : count === 4 ? 2 : count <= 6 || count === 9 ? 3 : 4);
/** 絵を並べるときは、2段まで。 */
const galleryColumns = (count: number) => (count <= 4 ? count : Math.ceil(count / 2));

function Groups({ groups, columns, className = "", children }: { groups: GroupCard[]; columns: number; className?: string; children: (group: GroupCard) => ReactNode }) {
  const rows = Math.ceil(groups.length / columns);
  return (
    <ul className={`groups ${className}`} data-rows={rows} data-columns={columns} style={{ "--columns": columns, "--rows": rows } as CSSProperties}>
      {groups.map((group) => <li key={group.index} className={group.drawn ? "card is-drawn" : "card"}>{children(group)}</li>)}
    </ul>
  );
}

const Order = ({ group, max }: { group: GroupCard; max: number }) => (
  <ol className="order">
    {group.members.map((m) => (
      <li key={m.id} aria-current={group.turn?.playerId === m.id ? "step" : undefined}><Dab no={m.no} /><Name text={m.name} max={max} /></li>
    ))}
  </ol>
);

/** 残り時間。絵の具の帯が減っていく。 */
function Timer({ clock }: { clock: Clock }) {
  return (
    <div className={clock.leftMs <= 10_000 ? "timer is-short" : "timer"} role="timer">
      <b>{toTime(clock.leftMs)}</b>
      <span><i style={{ width: `${(clock.leftMs / clock.totalMs) * 100}%` }} /></span>
    </div>
  );
}

function Lobby({ players, code }: { players: Views["projector"]["players"]; code: string }) {
  const columns = players.length <= 12 ? 3 : players.length <= 24 ? 4 : players.length <= 40 ? 5 : 7;
  return (
    <div className="lobby">
      <section>
        <div className="lead"><Forger /><p>1人1筆ずつ、みんなで1枚の絵を描こう。<br />でも<b>1人だけ、お題を知らない</b>人がいる…</p></div>
        <h2>参加者 {players.length}人{players.length < MIN_PLAYERS && `（${MIN_PLAYERS}人から遊べます）`}</h2>
        <ul className="roster" style={{ "--columns": columns } as CSSProperties}>
          {players.map((player) => <li key={player.id}><Name text={player.name} max={columns >= 7 ? 4.4 : 6} /></li>)}
        </ul>
      </section>
      <aside className="placard">
        <Qr value={playerUrl(code)} className="qr" />
        <p>スマホで読みとって参加</p>
        <p className="room-code"><small>部屋コード</small>{code}</p>
      </aside>
    </div>
  );
}

function BriefStage({ groups, round }: { groups: GroupCard[]; round: Round }) {
  return (
    <>
      <Groups groups={groups} columns={columnsFor(groups.length)}>
        {(group) => <><h2><GroupBadge index={group.index} /></h2><Order group={group} max={groups.length <= 6 ? 6 : 4.2} /></>}
      </Groups>
      <footer className="guide">
        <p><b>{groups.length > 1 ? "組ごとに集まって座ろう" : "丸くなって座ろう"}</b>　スマホでお題をたしかめよう。番号は、描く順番</p>
        <p className="count">見た人 <b>{round.seen}</b>／{round.total}</p>
      </footer>
    </>
  );
}

/** お絵描き中の1組。ほかの組の手がかりにならないよう、絵は出さない。 */
function Easel({ group, count }: { group: GroupCard; count: number }) {
  const { turn } = group;
  const clock = useClock(turn?.clock ?? null);
  const memberOf = (id: string | null) => group.members.find((m) => m.id === id);
  const now = turn && memberOf(turn.playerId);
  const next = turn && memberOf(turn.nextId);
  return (
    <>
      <h2><GroupBadge index={group.index} /><small>{turn ? `${turn.lap}／${LAPS}周目` : `${group.turnsDone}／${group.turnsTotal}筆`}</small></h2>
      <div className="progress"><i style={{ width: `${(group.turnsDone / group.turnsTotal) * 100}%` }} /></div>
      {now && clock ? (
        <>
          <p className="now-drawing"><Dab no={now.no} /><b><Name text={now.name} max={count <= 6 ? 6 : 4.2} /></b><time className={clock.leftMs <= 5_000 ? "is-short" : ""}>{Math.ceil(clock.leftMs / 1000)}<small>秒</small></time></p>
          <p className="next">{next ? <>次は <Name text={next.name} max={7} /></> : "最後の1筆！"}</p>
        </>
      ) : <p className="finished">{group.drawn ? "引き分け" : "✓ 描き終わり"}</p>}
      {count <= 3 && <Order group={group} max={6} />}
    </>
  );
}

function DrawStage({ groups, round }: { groups: GroupCard[]; round: Round }) {
  return (
    <>
      <Groups groups={groups} columns={columnsFor(groups.length)}>{(group) => <Easel group={group} count={groups.length} />}</Groups>
      <footer className="guide">
        <p>ジャンルは <b>{round.genre}</b>　自分の組の絵は、スマホで見よう</p>
        <p className="count">描いている組 <b>{groups.filter((g) => g.turn).length}</b></p>
      </footer>
    </>
  );
}

function TalkStage({ clock, round }: { clock: Clock; round: Round }) {
  return (
    <div className="talk">
      <div><Forger /><Timer clock={clock} /></div>
      <section>
        <p>ジャンルは <b>{round.genre}</b></p>
        <h2>だれの線が、あやしい？</h2>
        <ul className="rules">
          <li>「この線は、何のつもり？」と聞いてみよう</li>
          <li>お題そのものは、言わない。聞こえたら逆転される！</li>
          <li>自分の組の絵は、スマホで見られる</li>
        </ul>
      </section>
    </div>
  );
}

function VoteStage({ clock, groups }: { clock: Clock; groups: GroupCard[] }) {
  return (
    <>
      <Timer clock={clock} />
      <Groups groups={groups} columns={columnsFor(groups.length)}>
        {(group) => (
          <>
            <h2><GroupBadge index={group.index} /></h2>
            <p className="status">
              {group.drawn ? "引き分け" : group.voted === group.members.length ? <b>✓ 投票ずみ</b> : <><strong>{group.voted}</strong>／{group.members.length}人</>}
            </p>
          </>
        )}
      </Groups>
    </>
  );
}

function GuessStage({ clock, groups }: { clock: Clock; groups: GroupCard[] }) {
  const found = groups.filter((group) => group.found && !group.drawn);
  return (
    <>
      <Timer clock={clock} />
      <Groups groups={found} columns={columnsFor(found.length)}>
        {(group) => <><h2><GroupBadge index={group.index} /></h2><Forger /><p className="status">{group.guessDone ? <b>✓ 答えました</b> : "考え中…"}</p></>}
      </Groups>
      <footer className="guide"><p><b>お題は、まだ声に出さないで！</b>　ニセ画家が当てると、逆転になる</p></footer>
    </>
  );
}

function GalleryStage({ groups }: { groups: GroupCard[] }) {
  return (
    <Groups groups={groups} columns={galleryColumns(groups.length)} className="gallery">
      {(group) => (
        <>
          <div className="frame">{group.strokes ? <Picture strokes={group.strokes} label="この組の絵" /> : <p className="closed">公開しません</p>}</div>
          {group.result && (
            <p className="caption">
              <span><GroupBadge index={group.index} />{OUTCOMES[group.result.outcome].title}</span>
              {group.result.forger && <span>ニセ画家 <b><Name text={group.result.forger.name} max={6} /></b></span>}
            </p>
          )}
        </>
      )}
    </Groups>
  );
}

const TOP_MAX = 6;
const REST_MAX = 9;

function FinalStage({ standings }: { standings: Standing[] }) {
  const top = standings.filter((s) => s.rank === 1);
  const rest = standings.filter((s) => s.rank > 1);
  return (
    <div className="final" data-alone={rest.length === 0}>
      <section className="winner frame">
        <div>
          <Palette />
          <h2>1位　{top[0]?.score ?? 0}点</h2>
          <ul data-many={top.length > 2}>
            {top.slice(0, TOP_MAX).map((s) => <li key={s.id}><Name text={s.name} max={7} /></li>)}
            {top.length > TOP_MAX && <li>ほか{top.length - TOP_MAX}人</li>}
          </ul>
        </div>
      </section>
      {rest.length > 0 && (
        <section>
          <ol className="ranking">
            {rest.slice(0, REST_MAX).map((s) => <li key={s.id}><span>{s.rank}位</span><b><Name text={s.name} max={9} /></b><span>{s.score}点</span></li>)}
          </ol>
          {rest.length > REST_MAX && <p>ほかの人の順位は、スマホに出ています</p>}
        </section>
      )}
    </div>
  );
}

const TITLES = {
  lobby: GAME_TITLE, brief: "組分けとお題", draw: "お絵描き中", talk: "話し合い", vote: "ニセ画家は、だれ？",
  guess: "逆転チャンス！", judge: "まもなくお披露目", show: "作品のお披露目", result: "みんなの作品展", final: "合計の順位",
};

export function ProjectorScreen({ code }: { code: string }) {
  const { status, online, view } = useRoom("projector", code);
  const clock = useClock(view?.clock ?? null);
  const sound = useSounds(view?.phase, clock && Math.ceil(clock.leftMs / 1000));
  if (status !== "ready" || !view) return <RoomGate path="/projector" code={code} status={status} />;

  const { phase, round, groups } = view;
  return (
    <main className={`stage stage-${phase}`}>
      <OfflineBar online={online} />
      <header className="stage-head">
        <h1>{TITLES[phase]}</h1>
        {phase === "result" && round?.word && <p className="topic">お題<b><WordText word={{ ...round.word, yomi: null }} max={9} /></b></p>}
        {round && phase !== "final" && <p>{round.number}／{view.totalRounds}回{round.custom && phase !== "result" && "（司会者のお題）"}</p>}
        <button className="sound" onClick={sound.toggle}>{sound.on ? "🔔 音を止める" : "🔕 音を出す"}</button>
        {phase !== "lobby" && phase !== "result" && <p className="small-code">部屋コード <b>{code}</b></p>}
      </header>
      {phase === "lobby" && <Lobby players={view.players} code={code} />}
      {phase === "brief" && round && <BriefStage groups={groups} round={round} />}
      {phase === "draw" && round && <DrawStage groups={groups} round={round} />}
      {phase === "talk" && round && clock && <TalkStage clock={clock} round={round} />}
      {phase === "vote" && clock && <VoteStage clock={clock} groups={groups} />}
      {phase === "guess" && clock && <GuessStage clock={clock} groups={groups} />}
      {phase === "judge" && <div className="waiting"><div className="frame"><Forger /></div><p>ニセ画家は、だれだったのか…</p></div>}
      {phase === "show" && round && groups[0] && <ShowStage key={groups[0].index} group={groups[0]} round={round} count={view.groupCount} play={sound.play} />}
      {phase === "result" && round && <GalleryStage groups={groups} />}
      {phase === "final" && view.standings && <FinalStage standings={view.standings} />}
    </main>
  );
}
