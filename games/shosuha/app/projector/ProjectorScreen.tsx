import { useEffect, useRef, type ReactNode } from "react";
import { Qr, playerUrl, withBase } from "party-kit/client";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { Letter, LETTER, Logo, Mark, SIDES } from "@/app/components/Side";
import { useElapsed, useReducedMotion, useSecondsLeft } from "@/app/lib/browser";
import { useRoom } from "@/app/lib/party";
import { MAX_QUESTIONS, MIN_PLAYERS, countStep } from "@/shared/constants.mjs";
import type { Outcome, Side, Views } from "@/shared/types";
import { FitTags } from "./FitTags";
import { enableSound, play, useSoundReady } from "./sound";

type View = Views["projector"];
type Round = NonNullable<View["round"]>;

/** 多い側が落ちきって、生存者の一覧に変わるまでの時間。 */
const FALL_MS = 2600;

export function ProjectorScreen({ code }: { code: string }) {
  const { status, online, view } = useRoom("projector", code);
  const soundReady = useSoundReady();
  if (status !== "ready" || !view) return <RoomGate path="/projector" code={code} status={status} />;

  const { phase, round } = view;
  return (
    <main className="stage" data-phase={phase} data-reversed={phase !== "final" && round?.reversed}>
      <OfflineBar online={online} />
      {phase === "lobby" && <Lobby view={view} code={code} />}
      {phase === "final" && <Final view={view} />}
      {round && phase !== "lobby" && phase !== "final" && (
        <>
          <header className="stage-top">
            <p className="stage-number"><b>第{round.number}問</b><small>最大{MAX_QUESTIONS}問</small></p>
            <h1 data-long={[...round.question].length > 20}>{round.question}</h1>
            <p className="stage-alive"><small>生存者</small><b>{view.aliveCount}</b>人</p>
          </header>
          {/* key を問題ごとに変えて、演出を初めから見せる。 */}
          {phase === "question" && <Question key={round.id} view={view} round={round} />}
          {phase === "closed" && <Closed key={round.id} round={round} />}
          {phase === "count" && <Count key={round.id} view={view} round={round} />}
          {phase === "result" && <Result key={round.id} view={view} round={round} />}
          <footer className="stage-foot">
            {phase === "question" ? (
              <>
                <p>回答 <b>{round.answeredCount}</b> / {view.aliveCount}人</p>
                {round.guesserCount > 0 && <p>脱落者の予想 <b>{round.guessedCount}</b> / {round.guesserCount}人</p>}
              </>
            ) : <Logo />}
            <p className="stage-code">途中参加 <b>{code}</b></p>
          </footer>
        </>
      )}
      {!soundReady && <button className="btn sound-on" onClick={enableSound}>音を出す</button>}
    </main>
  );
}

function Lobby({ view, code }: { view: View; code: string }) {
  return (
    <section className="lobby">
      <div className="lobby-title">
        <h1><Logo /></h1>
        <p>2択に答えて、<b>少ない側</b>だけが生き残る</p>
      </div>
      <div className="lobby-join">
        <Qr value={playerUrl(code)} className="lobby-qr" />
        <p>部屋コード<b>{code}</b></p>
        <small>{window.location.host + withBase("")}</small>
      </div>
      <div className="lobby-people">
        <p>参加者 <b>{view.playerCount}</b>人{view.playerCount < MIN_PLAYERS && `（${MIN_PLAYERS}人から始められます）`}</p>
        <FitTags people={view.people} max={40} />
      </div>
    </section>
  );
}

/** 左が赤のA、右が青のB。 */
function Arena({ round, lose, children }: { round: Round; lose?: Side | null; children?: (side: Side) => ReactNode }) {
  return (
    <div className="arena">
      {SIDES.map((side) => (
        <section key={side} className="half" data-side={side} data-lose={lose === side} data-compact={Boolean(children)}>
          <div className="half-head">
            <Letter side={side} />
            <span className="emoji" aria-hidden="true">{round[side].emoji || <Mark side={side} />}</span>
            <h2 data-long={[...round[side].text].length > 6}>{round[side].text}</h2>
          </div>
          {children?.(side)}
        </section>
      ))}
    </div>
  );
}

function Question({ view, round }: { view: View; round: Round }) {
  const seconds = useSecondsLeft(view);
  useEffect(() => play("gong"), []);
  useEffect(() => {
    if (seconds > 0 && seconds <= 5) play("second");
  }, [seconds]);
  return (
    <>
      <Arena round={round} />
      <p className="timer" data-hurry={seconds <= 5}><b>{seconds}</b><small>びょう</small></p>
      {round.reversed && <p className="reverse-flag">逆転問題！ <b>多い側</b>が生き残る</p>}
    </>
  );
}

function Closed({ round }: { round: Round }) {
  useEffect(() => play("roll"), []);
  return (
    <>
      <Arena round={round} />
      <div className="closed">
        <p>締め切り！</p>
        <h2>{round.reversed ? "多い" : "少ない"}のは…</h2>
      </div>
    </>
  );
}

/** 両側を同時に1人ずつ数える。先に止まったほうが少ない側だと、見ていて分かる。 */
function Count({ view, round }: { view: View; round: Round }) {
  const { a, b, aCount, bCount } = view.ballots!;
  const reduced = useReducedMotion();
  const most = Math.max(aCount, bCount);
  const step = countStep(most);
  const passed = useElapsed(view.elapsedMs, step * most);
  const counted = reduced ? most : Math.min(most, Math.floor(passed / step));
  useEffect(() => {
    if (counted > 0) play("count");
  }, [counted]);
  const total = { a: aCount, b: bCount };
  const people = { a, b };
  return (
    <Arena round={round}>
      {(side) => (
        <>
          <p className="half-count"><b>{Math.min(counted, total[side])}</b>人</p>
          <FitTags people={people[side]} max={46} shown={Math.min(counted, total[side])} />
        </>
      )}
    </Arena>
  );
}

const HEADLINE: Record<Exclude<Outcome["kind"], "split">, [string, string]> = {
  tie: ["同数！", "差がつかないので、全員セーフ"],
  same: ["みんな同じ側！", "差がつかないので、全員セーフ"],
  void: ["無効！", "だれも答えなかったので、全員セーフ"],
};

function Result({ view, round }: { view: View; round: Round }) {
  const outcome = round.outcome!;
  const { kind, survive, none, outCount } = outcome;
  const passed = useElapsed(view.elapsedMs, FALL_MS);
  const wasFalling = useRef(view.elapsedMs < FALL_MS);
  useEffect(() => {
    if (wasFalling.current) play(outCount > 0 ? "fall" : "safe");
  }, [outCount]);

  if (kind !== "void" && passed < FALL_MS) {
    const { a, b, aCount, bCount, none: silent } = view.ballots!;
    const people = { a, b };
    const total = { a: aCount, b: bCount };
    const lose = survive && (survive === "a" ? "b" : "a");
    return (
      <>
        <Arena round={round} lose={lose}>
          {(side) => (
            <>
              <p className="half-count"><b>{total[side]}</b>人</p>
              <FitTags people={people[side]} max={46} />
              {survive && <p className="verdict">{side === survive ? "生き残り" : "脱落"}</p>}
            </>
          )}
        </Arena>
        {silent.length > 0 && <p className="silent">無回答で脱落　{silent.slice(0, 6).map((p) => p.name).join("、")}{silent.length > 6 && ` ほか${silent.length - 6}人`}</p>}
      </>
    );
  }

  const title = kind === "split" ? `${LETTER[survive!]}「${round[survive!].text}」が生き残り` : HEADLINE[kind][0];
  const counts = `A ${outcome.a}人 ／ B ${outcome.b}人${none ? ` ／ 無回答 ${none}人` : ""}`;
  const safe = kind !== "split" && (none > 0 && kind !== "void" ? "　無回答の人だけが脱落" : `　${HEADLINE[kind][1]}`);
  return (
    <section className="after" data-side={survive ?? "none"}>
      <div className="after-head">
        {survive && <Mark side={survive} />}
        <div>
          <h2>{title}</h2>
          <p>
            {kind !== "void" && counts}{safe}
            {outcome.hitCount > 0 && <span className="hit">読み的中 {outcome.hitCount}人</span>}
          </p>
        </div>
      </div>
      <div className="after-people">
        <p>{view.over ? "決着！　残ったのは" : "生存者"} <b>{view.aliveCount}</b>人</p>
        <FitTags key={view.aliveCount} people={view.people} max={130} />
      </div>
      {view.revived.length > 0 && <p className="revived">敗者復活！　{view.revived.slice(0, 5).map((p) => p.name).join("、")}{view.revived.length > 5 && ` ほか${view.revived.length - 5}人`}</p>}
      {view.nextReversed && <p className="reverse-next"><small>次は</small>逆転問題<span><b>多い側</b>が生き残る！</span></p>}
    </section>
  );
}

function Final({ view }: { view: View }) {
  useEffect(() => play("win"), []);
  return (
    <section className="final" data-masters={view.masters.length > 0}>
      <div className="final-winners">
        <h1>{view.people.length === 0 ? "優勝者なし" : "優勝"}</h1>
        <FitTags people={view.people} max={150} />
      </div>
      <div className="final-masters">
        <h2>読みの達人<small>{view.masters.length > 0 ? `読みポイント ${view.masterPoints}点` : "今回はいませんでした"}</small></h2>
        {view.masters.length > 0 && <FitTags people={view.masters} max={56} />}
      </div>
    </section>
  );
}
