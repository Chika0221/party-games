import { useEffect } from "react";
import { Qr, playerUrl } from "party-kit/client";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { goalOf, Mark, Prize, roundLabel, twistText, twistTitle } from "@/app/components/Rule";
import { useSecondsLeft } from "@/app/lib/browser";
import { useRoom } from "@/app/lib/party";
import { GAME_TITLE, TWISTS } from "@/shared/constants.mjs";
import type { Standing, Views } from "@/shared/types";
import { FitNames } from "./FitNames";
import { Reveal } from "./Reveal";
import { enableSound, play, useSoundReady } from "./sound";

type View = Views["projector"];

const RANKS_SHOWN = 7;

export function ProjectorScreen({ code }: { code: string }) {
  const { status, online, view } = useRoom("projector", code);
  if (status !== "ready" || !view) return <RoomGate path="/projector" code={code} status={status} />;
  return <Stage view={view} code={code} online={online} />;
}

function Stage({ view, code, online }: { view: View; code: string; online: boolean }) {
  const { phase, round, cards } = view;
  const soundReady = useSoundReady();
  const hasWinner = Boolean(round?.outcome?.winner);
  const lastNumber = round?.last?.number;
  const lastCount = round?.last?.count ?? 0;

  useEffect(() => {
    if (phase === "intro") play("notice");
    if ((phase === "result" && hasWinner) || phase === "final") play("win");
  }, [phase, hasWinner]);
  useEffect(() => {
    if (lastNumber) play(lastCount === 0 ? "empty" : lastCount === 1 ? "alone" : "clash");
  }, [lastNumber, lastCount]);

  return (
    <main className="stage" data-phase={phase}>
      <OfflineBar online={online} />
      <header className="stage-top">
        <p>{round && phase !== "final" ? roundLabel(view) : GAME_TITLE}</p>
        {round && phase !== "intro" && phase !== "final" && (
          <p className="stage-rule">
            {round.twist !== "normal" && <strong className="twist">{TWISTS[round.twist].title}</strong>}
            {round.twist === "ban" ? twistText(round) : `ひとりだけの、${goalOf(round)}数が勝ち`}
          </p>
        )}
        <div className="stage-side">
          {!soundReady && <button className="btn sound-on" onClick={enableSound}>音を出す</button>}
          {phase !== "lobby" && <p>途中参加 <b>{code}</b></p>}
        </div>
      </header>
      {phase === "lobby" && <Lobby view={view} code={code} />}
      {phase === "intro" && <Intro view={view} />}
      {phase === "pick" && <Pick view={view} />}
      {phase === "reveal" && round && cards && <Reveal round={round} cards={cards} />}
      {phase === "result" && <Result view={view} code={code} />}
      {phase === "final" && <Final view={view} />}
    </main>
  );
}

function Lobby({ view, code }: { view: View; code: string }) {
  return (
    <div className="lobby">
      <section>
        <div className="lobby-title">
          <Mark />
          <h1>{GAME_TITLE}</h1>
        </div>
        <p className="lobby-rule">だれともかぶらない、<b>いちばん小さい数</b>を選んだ人が勝ち</p>
        <p className="lobby-count"><b className="num">{view.playerCount}</b>人が参加中</p>
        <FitNames names={view.players.map((p) => ({ key: p.id, name: p.name }))} max={3.6} className="tags" />
      </section>
      <aside>
        <Qr value={playerUrl(code)} className="qr" />
        <p>スマホで読み取って参加</p>
        <p className="lobby-code">部屋コード<b>{code}</b></p>
      </aside>
    </div>
  );
}

function Intro({ view }: { view: View }) {
  const round = view.round!;
  return (
    <div className="intro" data-twist={round.twist}>
      <div className="letter">
        <p>{round.number === 1 ? "このゲームの決まり" : round.twist === "normal" ? "この回は" : "この回だけの決まり"}</p>
        <h1>{twistTitle(round)}</h1>
        <p className="intro-text">{twistText(round)}</p>
        {round.number === 1 && <Example />}
      </div>
      <p className="intro-foot"><span><b className="num">1</b>から<b className="num">{round.limit}</b>まで</span><span><Prize round={round} /></span><span>2番目は <b className="num">{round.secondPrize}</b>点</span></p>
    </div>
  );
}

/** 1回目だけ見せる、勝ち方の例。 */
function Example() {
  const cards = [["1", "clash", "かぶり"], ["1", "clash", "かぶり"], ["2", "alone", "勝ち！"], ["4", "plain", "ひとり"]];
  return (
    <ul className="example" aria-label="例：1は2人でかぶり、ひとりだけの2が勝ち">
      {cards.map(([number, state, text], index) => (
        <li key={index} data-state={state}><b className="num">{number}</b><span>{text}</span></li>
      ))}
    </ul>
  );
}

function Pick({ view }: { view: View }) {
  const round = view.round!;
  const seconds = useSecondsLeft(view);
  const hurry = seconds <= 5;
  useEffect(() => {
    if (hurry && seconds > 0) play("hurry");
  }, [hurry, seconds]);
  return (
    <div className="picking">
      <section>
        <p className="range"><b className="num">1</b><i>から</i><b className="num">{round.limit}</b></p>
        <p>スマホで、こっそり<b>{round.picksPerPlayer === 2 ? "2つ" : "1つ"}</b>選ぶ</p>
        <p className="stage-clock" data-hurry={hurry} role="timer">残り<b className="num">{seconds}</b>秒</p>
        <p className="stage-prize"><Prize round={round} /></p>
      </section>
      <section>
        <p className="picking-count"><b className="num">{round.pickedCount}</b> / {view.playerCount}人が選びました</p>
        <FitNames
          names={view.players.map((p) => ({ key: p.id, name: p.name, done: p.picked }))}
          max={4.6} className="envelopes"
        />
      </section>
    </div>
  );
}

function Result({ view, code }: { view: View; code: string }) {
  const round = view.round!;
  const { winner, second, void: isVoid, carry } = round.outcome!;
  return (
    <div className="result">
      <section className="winner" data-none={!winner}>
        {winner ? (
          <>
            <b className="winner-number num">{winner.number}</b>
            <div>
              <p>この回の勝ち</p>
              <h1>{winner.name}</h1>
              <p className="gain">+{winner.points}点</p>
            </div>
          </>
        ) : (
          <div>
            <h1>{isVoid ? "無効の回" : "勝者なし"}</h1>
            <p>{isVoid ? "選んだ人が1人以下でした" : "ひとりだけの数が、ありませんでした"}</p>
          </div>
        )}
      </section>
      <section className="after">
        {second && <p>2番目は「<b className="num">{second.number}</b>」の <b>{second.name}</b>　+{second.points}点</p>}
        {carry > 0 && !round.isLast && <p className="carry">次の回の勝者に <b>+{carry}点</b> を持ち越し</p>}
        <div className="join-late">
          <Qr value={playerUrl(code)} className="qr" />
          <p>途中からでも参加できます</p>
        </div>
      </section>
      <section className="ranks">
        <h2>順位</h2>
        <Ranks standings={view.standings!} />
        {view.playerCount > RANKS_SHOWN && <p>自分の順位は、スマホに出ています</p>}
      </section>
    </div>
  );
}

/** 入る数だけ見せる。大人数のときは、0点の同順位がずらりと並ぶのを避ける。 */
function Ranks({ standings }: { standings: Standing[] }) {
  const shown = standings.length > RANKS_SHOWN ? standings.filter((s) => s.score > 0).slice(0, RANKS_SHOWN) : standings;
  if (shown.length === 0) return <p>得点した人は、まだいません</p>;
  return (
    <ol>
      {shown.map((s) => (
        <li key={s.id} data-top={s.rank === 1 && s.score > 0}>
          <span><b className="num">{s.rank}</b>位</span>
          <strong>{s.name}</strong>
          <span><b className="num">{s.score}</b>点</span>
        </li>
      ))}
    </ol>
  );
}

function Final({ view }: { view: View }) {
  const standings = view.standings!;
  const champions = standings.filter((s) => s.rank === 1 && s.score > 0);
  const rest = standings.filter((s) => !champions.includes(s));
  return (
    <div className="final">
      <section className="champion">
        <p>{champions.length > 0 ? "優勝" : "総合結果"}</p>
        {champions.length > 0 ? (
          <>
            <FitNames names={champions.map((s) => ({ key: s.id, name: s.name }))} max={champions.length === 1 ? 6 : 4} />
            <p className="gain"><b className="num">{champions[0].score}</b>点</p>
          </>
        ) : <h1>優勝者なし</h1>}
      </section>
      <section className="ranks">
        <h2>順位</h2>
        {champions.length < standings.length && <Ranks standings={rest} />}
      </section>
      {view.highlights!.length > 0 && (
        <ul className="highlights">
          {view.highlights!.map((h) => (
            <li key={h.title}>
              <p>{h.title}</p>
              <b className="num">{h.value}</b>
              <p>{h.text}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
