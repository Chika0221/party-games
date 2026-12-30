import { Qr, playerUrl } from "party-kit/client";
import type { CSSProperties, ReactNode } from "react";
import { Fit, Forest, GroupBadge, Moon, OUTCOMES, Wolf, WordText } from "@/app/components/Night";
import { Prompt } from "@/app/components/Prompt";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { useRoom } from "@/app/lib/party";
import { toTime, useClock } from "@/app/lib/useClock";
import { GAME_TITLE, GROUPS, MIN_PLAYERS } from "@/shared/constants.mjs";
import type { Clock, GroupCard, Round, Standing, Views } from "@/shared/types";
import { useSounds } from "./useSounds";

/** 組の数 → 横に並べる数。15組でも3段に収める。 */
const columnsFor = (count: number) => (count <= 3 ? count : count === 4 ? 2 : count <= 6 ? 3 : count <= 8 ? 4 : count <= 10 ? 5 : count <= 12 ? 4 : 5);

function Groups({ groups, children }: { groups: GroupCard[]; children: (group: GroupCard) => ReactNode }) {
  const columns = columnsFor(groups.length);
  const rows = Math.ceil(groups.length / columns);
  return (
    <ul className="groups" data-rows={rows} data-columns={columns} data-tall={groups.some((g) => g.members.length > 6)} style={{ "--columns": columns, "--rows": rows } as CSSProperties}>
      {groups.map((group) => <li key={group.index} className={`group ${group.drawn ? "is-drawn" : ""}`}>{children(group)}</li>)}
    </ul>
  );
}

const Names = ({ group }: { group: GroupCard }) => (
  <ul className="names">{group.members.map((m) => <li key={m.id}><Fit text={m.name} max={6} /></li>)}</ul>
);

/** 残り時間。月のまわりの輪が減っていく。 */
function MoonTimer({ clock }: { clock: Clock }) {
  const round = 2 * Math.PI * 47;
  return (
    <div className={clock.leftMs <= 10_000 ? "timer is-short" : "timer"} role="timer">
      <Moon />
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="47" className="timer-track" />
        <circle
          cx="50" cy="50" r="47" className="timer-ring"
          strokeDasharray={round} strokeDashoffset={round * (1 - Math.min(1, clock.leftMs / clock.totalMs))}
        />
      </svg>
      <b>{toTime(clock.leftMs)}</b>
    </div>
  );
}

function Lobby({ players, code }: { players: Views["projector"]["players"]; code: string }) {
  const columns = players.length <= 12 ? 3 : players.length <= 24 ? 4 : players.length <= 40 ? 5 : 6;
  return (
    <div className="lobby">
      <section>
        <p className="lead">1人だけ、<b>違う言葉</b>を持った「ウルフ」がいる。<br />会話で見つけだそう。自分がウルフかも？</p>
        <h2>参加者 {players.length}人{players.length < MIN_PLAYERS && `（${MIN_PLAYERS}人から遊べます）`}</h2>
        <ul className="roster" data-columns={columns} style={{ "--columns": columns } as CSSProperties}>
          {players.map((player) => <li key={player.id}><Fit text={player.name} max={columns >= 5 ? 6.5 : 7} /></li>)}
        </ul>
      </section>
      <aside>
        <Qr value={playerUrl(code)} className="qr" />
        <p>スマホで読みとって参加</p>
        <p className="room-code"><small>部屋コード</small>{code}</p>
      </aside>
    </div>
  );
}

function WordsStage({ groups, round }: { groups: GroupCard[]; round: Round }) {
  return (
    <>
      <Groups groups={groups}>
        {(group) => <><h2><GroupBadge index={group.index} /><span>{GROUPS[group.index].animal}</span></h2><Names group={group} /></>}
      </Groups>
      <footer className="guide">
        <p><b>{groups.length > 1 ? "組ごとに集まり、ほかの組とはなれて座ろう" : "丸くなって座ろう"}</b>　スマホで言葉をたしかめよう</p>
        <p className="count">見た人 <b>{round.seen}</b>／{round.total}</p>
      </footer>
    </>
  );
}

function TalkStage({ clock, round }: { clock: Clock; round: Round }) {
  return (
    <div className="talk">
      <MoonTimer clock={clock} />
      <div>
        <Prompt round={round} elapsedMs={clock.elapsedMs} />
        <ul className="rules">
          <li>言葉そのものは、言わない</li>
          <li>みんなと少し違うのは、だれ？ 自分がウルフかも？</li>
          <li>スマホのボタンで、言葉はいつでも見られる</li>
        </ul>
      </div>
    </div>
  );
}

function VoteStage({ clock, groups }: { clock: Clock; groups: GroupCard[] }) {
  return (
    <div className="with-timer">
      <MoonTimer clock={clock} />
      <Groups groups={groups}>
        {(group) => (
          <>
            <h2><GroupBadge index={group.index} /></h2>
            {groups.length === 1 && <Names group={group} />}
            <p className="status">
              {group.drawn ? "引き分け" : group.voted === group.members.length ? <b>✓ 投票ずみ</b> : <><strong>{group.voted}</strong>／{group.members.length}人</>}
            </p>
          </>
        )}
      </Groups>
    </div>
  );
}

function GuessStage({ clock, groups }: { clock: Clock; groups: GroupCard[] }) {
  const found = groups.filter((group) => group.found && !group.drawn);
  return (
    <>
      <div className="with-timer">
        <MoonTimer clock={clock} />
        <Groups groups={found}>
          {(group) => (
            <>
              <h2><GroupBadge index={group.index} /></h2>
              <Wolf />
              <p className="status">{group.guessDone ? <b>✓ 答えました</b> : "考え中…"}</p>
            </>
          )}
        </Groups>
      </div>
      <footer className="guide"><p><b>市民の言葉は、まだ声に出さないで！</b>　ほかの組も、このまま待とう</p></footer>
    </>
  );
}

/** wide は1段に収まるとき、alone は1組だけのとき。票の内訳は、スマホにも出る。 */
function ResultCard({ group, wide, alone }: { group: GroupCard; wide: boolean; alone: boolean }) {
  const { result } = group;
  if (!result) return null;
  const { icon, title, note } = OUTCOMES[result.outcome];
  const wolves = result.members.filter((m) => m.wolf);
  return (
    <div className={`reveal reveal-${result.outcome}`} style={{ "--order": group.index } as CSSProperties}>
      <h2><GroupBadge index={group.index} /></h2>
      {result.outcome !== "draw" && (
        <div className="unmask">
          <Moon /><Wolf />
          <p>{wolves.map((wolf) => <b key={wolf.id}><Fit text={wolf.name} max={6} /></b>)}</p>
        </div>
      )}
      <p className="verdict"><b><i aria-hidden="true">{icon}</i>{title}</b>{wide && <span>{note}</span>}</p>
      {result.guesses.map((guess) => (
        <p key={guess.name} className="answer">「<Fit text={guess.text} max={wide ? 14 : 6} />」{guess.correct ? "正解" : "はずれ"}</p>
      ))}
      {alone && (
        <ul className="tally">
          {result.members.map((m) => <li key={m.id}><Fit text={m.name} max={7} /><span>{m.votes}票</span><b>+{m.points}点</b></li>)}
        </ul>
      )}
    </div>
  );
}

function ResultStage({ groups, round }: { groups: GroupCard[]; round: Round }) {
  return (
    <>
      {round.words && (
        <dl className="answers">
          <div><dt>市民の言葉</dt><dd><WordText word={round.words.citizen} max={9} /></dd></div>
          <div className="is-wolf"><dt>ウルフの言葉</dt><dd><WordText word={round.words.wolf} max={9} /></dd></div>
        </dl>
      )}
      <Groups groups={groups}>{(group) => <ResultCard group={group} wide={groups.length <= 3} alone={groups.length === 1} />}</Groups>
    </>
  );
}

const TOP_MAX = 6;
const REST_MAX = 10;

function FinalStage({ standings }: { standings: Standing[] }) {
  const top = standings.filter((s) => s.rank === 1);
  const rest = standings.filter((s) => s.rank > 1);
  return (
    <div className="final">
      <section className="winner">
        <Moon />
        <h2>1位　{top[0]?.score ?? 0}点</h2>
        <ul data-many={top.length > 2}>
          {top.slice(0, TOP_MAX).map((s) => <li key={s.id}><Fit text={s.name} max={8} /></li>)}
          {top.length > TOP_MAX && <li>ほか{top.length - TOP_MAX}人</li>}
        </ul>
      </section>
      <section>
        <ol className="ranking">
          {rest.slice(0, REST_MAX).map((s) => <li key={s.id}><span>{s.rank}位</span><b><Fit text={s.name} max={9} /></b><span>{s.score}点</span></li>)}
        </ol>
        {rest.length > REST_MAX && <p>ほかの人の順位は、スマホに出ています</p>}
      </section>
    </div>
  );
}

const TITLES = {
  lobby: GAME_TITLE, words: "組分けと、言葉の配布", talk: "話し合い", vote: "ウルフは、だれ？",
  guess: "ウルフ発見！ 逆転チャンス", judge: "まもなく結果発表", result: "ウルフの正体", final: "合計の順位",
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
      <Forest />
      <header className="stage-head">
        <h1>{TITLES[phase]}</h1>
        {round && phase !== "final" && <p>第{round.number}回{round.custom && "（司会者が作った言葉）"}</p>}
        <button className="sound" onClick={sound.toggle}>{sound.on ? "🔔 音を止める" : "🔕 音を出す"}</button>
        {phase !== "lobby" && <p className="small-code">部屋コード <b>{code}</b></p>}
      </header>
      {phase === "lobby" && <Lobby players={view.players} code={code} />}
      {phase === "words" && round && <WordsStage groups={groups} round={round} />}
      {phase === "talk" && round && clock && <TalkStage clock={clock} round={round} />}
      {phase === "vote" && clock && <VoteStage clock={clock} groups={groups} />}
      {phase === "guess" && clock && <GuessStage clock={clock} groups={groups} />}
      {phase === "judge" && <div className="waiting"><Moon /><Wolf /><p>月が、ウルフの正体を照らす…</p></div>}
      {phase === "result" && round && <ResultStage groups={groups} round={round} />}
      {phase === "final" && view.standings && <FinalStage standings={view.standings} />}
    </main>
  );
}
