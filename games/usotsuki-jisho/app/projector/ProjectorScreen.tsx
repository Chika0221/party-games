import { playerUrl, Qr } from "party-kit/client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { authorLabel, joinNames } from "@/app/components/names";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { Timer } from "@/app/components/Timer";
import { useRoom } from "@/app/lib/party";
import { GAME_TITLE } from "@/shared/constants.mjs";
import type { Option, RankRow, Views } from "@/shared/types";
import { enableSound, play } from "./sound";

type View = Views["projector"];
type Round = NonNullable<View["round"]>;

const VOTERS_MAX = 12;
const RANKING_ROWS = 10;

export function ProjectorScreen({ code }: { code: string }) {
  const { status, online, view } = useRoom("projector", code);
  const [sound, setSound] = useState(false);
  const { phase, step, round } = view ?? {};
  const lastStep = useRef(step);
  const latest = round?.options?.find(({ id }) => id === round.latest)?.result?.kind;

  useEffect(() => {
    // 開き直しただけのときは鳴らさない。
    if (lastStep.current && lastStep.current !== step) {
      if (phase === "writing") play("word");
      if (phase === "reveal" && latest) play(latest === "real" ? "real" : "lie");
    }
    lastStep.current = step;
  }, [phase, step, latest]);

  if (status !== "ready" || !view) return <RoomGate path="/projector" code={code} status={status} />;
  return (
    <main className="stage" data-phase={view.phase}>
      <OfflineBar online={online} />
      {view.phase === "lobby" ? <Lobby view={view} code={code} /> : <Page view={view} code={code} />}
      {!sound && (
        <button className="btn sound-on" onClick={() => { enableSound(); setSound(true); }}>音を出す</button>
      )}
    </main>
  );
}

type Room = { l: number; m: number; s: number };

/** 場所に入る文字数（大・中・小の字のとき）から、字の大きさと出す人数を決める。 */
function fitNames(players: View["players"], room: Room) {
  let used = 0;
  let count = 0;
  for (const { name, done } of players) {
    used += [...name].length + (done ? 4 : 2);
    if (used <= room.s) count += 1;
  }
  return { size: used <= room.l ? "l" : used <= room.m ? "m" : "s", shown: players.slice(0, count) };
}

function NameTags({ players, room }: { players: View["players"]; room: Room }) {
  const { size, shown } = fitNames(players, room);
  return (
    <ul className="tags" data-size={size}>
      {shown.map(({ id, name, done }) => <li key={id} data-done={done}>{done && "✓ "}{name}</li>)}
      {shown.length < players.length && <li>ほか{players.length - shown.length}人</li>}
    </ul>
  );
}

/** 閉じた辞典の表紙。 */
function Lobby({ view, code }: { view: View; code: string }) {
  return (
    <section className="lobby">
      <div className="lobby-main">
        <p className="lobby-lead">見たことのない言葉に、うその意味を。<br />本物を見抜いた人と、だました人に点が入ります。</p>
        <h2>参加者 {view.playerCount}人</h2>
        {/* 入ったばかりの人が見えるよう、新しい順に並べる。 */}
        <NameTags players={view.players.toReversed()} room={{ l: 90, m: 160, s: 270 }} />
      </div>
      <aside className="lobby-join">
        <Qr value={playerUrl(code)} className="lobby-qr" />
        <p>スマホで読み取って参加</p>
        <p>部屋コード<b>{code}</b></p>
      </aside>
      <h1 className="lobby-title">{GAME_TITLE}</h1>
    </section>
  );
}

function Page({ view, code }: { view: View; code: string }) {
  const { phase, round } = view;
  const withWord = round && phase !== "scores" && phase !== "final";
  return (
    <section className="page">
      <header className="page-bar">
        <p>{GAME_TITLE}</p>
        {withWord && <p><b>第{round.number}回</b> / {view.totalRounds}</p>}
        {withWord && round.isFinal && <p className="double">最後の回 得点2倍</p>}
        <Timer msLeft={round?.msLeft ?? null} />
        <p className="page-code">途中参加 <b>{code}</b></p>
      </header>
      <div className="page-body">
        <div className="page-main"><Scene view={view} /></div>
        {withWord && <Headword key={round.id} round={round} />}
      </div>
    </section>
  );
}

/** 縦書きの見出し語。長い言葉ほど小さくして、1行に収める。 */
function Headword({ round }: { round: Round }) {
  return (
    <h1 className="stage-word" style={{ "--len": [...round.word].length } as CSSProperties}>
      <span>{round.word}</span>
      <small>{round.yomi}</small>
    </h1>
  );
}

function Scene({ view }: { view: View }) {
  const { phase, round } = view;
  switch (phase) {
    case "writing":
      return (
        <div className="writing">
          <h2>この言葉の意味は？</h2>
          <p>本物らしい<b>うその意味</b>を、スマホに書いてください</p>
          <p className="example">例: 「祭りの前の日に、道具をみがくこと。」</p>
          <p className="count">書いた人 <b>{round!.doneCount}</b> / {view.playerCount}人</p>
          <NameTags players={view.players} room={{ l: 160, m: 240, s: 390 }} />
        </div>
      );
    case "check":
      return (
        <div className="center">
          <h2>しめきりました</h2>
          <p>うそを辞典にまぜています…</p>
        </div>
      );
    case "voting":
      return (
        <div className="senses-wrap">
          <h2>本物の意味はどれ？ <small>投票した人 <b>{round!.doneCount}</b> / {view.playerCount}人</small></h2>
          <Senses options={round!.options!} />
        </div>
      );
    case "reveal":
      return <Reveal round={round!} />;
    case "best":
      return (
        <div className="senses-wrap">
          <h2>ボツの名作 <small>おしくも選ばれなかった、うそ</small></h2>
          <ul className="best">
            {view.best!.map(({ text, authors }) => (
              <li key={text}><p>{text}</p><small>{authorLabel({ kind: "player", authors })}</small></li>
            ))}
          </ul>
        </div>
      );
    case "scores":
      return (
        <div className="senses-wrap">
          <h2>ここまでの順位</h2>
          <Ranking rows={view.ranking!.slice(0, RANKING_ROWS)} />
          <Rest count={view.ranking!.length - RANKING_ROWS} />
        </div>
      );
    case "final":
      return <Final ranking={view.ranking!} />;
  }
}

function Senses({ options }: { options: Option[] }) {
  return (
    <ol className="senses" data-few={options.length <= 4}>
      {options.map(({ id, text }) => <li key={id}><b>{id}</b><span>{text}</span></li>)}
    </ol>
  );
}

function Reveal({ round }: { round: Round }) {
  const options = round.options!;
  const latest = options.find(({ id }) => id === round.latest);
  if (!latest?.result) {
    return (
      <div className="senses-wrap">
        <h2>しめきり！ <small>うそから順に、めくります</small></h2>
        <Senses options={options} />
      </div>
    );
  }
  const { kind, voters } = latest.result;
  const real = kind === "real";
  return (
    <div className="reveal">
      {/* key を選択肢ごとに変えて、めくるたびに動かす。 */}
      <article key={latest.id} className="sheet" data-kind={kind}>
        <p className="sheet-text"><b>{latest.id}</b><span>{latest.text}</span></p>
        <div className="sheet-back">
          <p className="stamp">{real ? "本物！" : "うそ！"}</p>
          <div>
            <h2>{real ? "これが本物の意味！" : `${authorLabel(latest.result)}のうそ！`}</h2>
            {real && round.note && <p className="note">豆知識: {round.note}</p>}
            <p className="voters">
              <strong>{real ? "見抜いた人" : "だまされた人"} {voters.length}人</strong>
              {joinNames(voters, VOTERS_MAX)}
            </p>
          </div>
        </div>
      </article>
      <ul className="tabs">
        {options.map(({ id, result }) => (
          <li key={id} data-kind={result?.kind} data-now={id === latest.id}>
            <b>{id}</b>
            {result ? `${result.kind === "real" ? "本物" : "うそ"} ${result.voters.length}票` : "？"}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Ranking({ rows }: { rows: RankRow[] }) {
  return (
    <ol className="ranking">
      {rows.map((row) => (
        <li key={row.id} data-rank={row.rank}>
          <span>{row.rank}位</span>
          <span className="ranking-name">{row.name}</span>
          <small>{row.gain > 0 && `＋${row.gain}`}</small>
          <b>{row.score}点</b>
        </li>
      ))}
    </ol>
  );
}

const Rest = ({ count }: { count: number }) => (count > 0 ? <p className="rest">ほか{count}人の順位は、スマホで見られます</p> : null);

/** 3位、2位、1位の順に、少しずつ間をあけて出す。 */
function Final({ ranking }: { ranking: RankRow[] }) {
  const places = [1, 2, 3].map((rank) => ({ rank, rows: ranking.filter((row) => row.rank === rank) }));
  return (
    <div className="final">
      <h2>総合結果</h2>
      <ol>
        {places.filter(({ rows }) => rows.length > 0).map(({ rank, rows }) => (
          <li key={rank} data-rank={rank} data-many={rows.length > 2}>
            <span>{rank}位</span>
            <strong>{joinNames(rows.map(({ name }) => name), rank === 1 ? 4 : 3)}</strong>
            <b>{rows[0].score}点</b>
          </li>
        ))}
      </ol>
      <p className="final-title">うそつき名人の誕生！</p>
      <Rest count={ranking.filter((row) => row.rank > 3).length} />
    </div>
  );
}
