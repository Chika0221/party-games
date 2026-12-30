import { useEffect, useRef, type CSSProperties } from "react";
import { playerUrl, Qr, withBase } from "party-kit/client";
import { CategoryTag, Logo, MeasureTag } from "@/app/components/Marks";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { useRoom } from "@/app/lib/party";
import { useRemaining } from "@/app/lib/useRemaining";
import { ANSWER_MS, POLL_MIN, POLL_MS } from "@/shared/constants.mjs";
import { formatNumber } from "@/shared/number.mjs";
import type { Guess, Ranked, Round, Views } from "@/shared/types";
import { NumberLine } from "./NumberLine";
import { enableSound, play, useSoundReady } from "./sound";

type View = Views["projector"];
const RANK_ROWS = 8;
const PODIUM_NAMES = 3;

export function ProjectorScreen({ code }: { code: string }) {
  const { status, online, view } = useRoom("projector", code);
  const soundReady = useSoundReady();
  const phase = view?.phase;
  const last = useRef(phase);
  useEffect(() => {
    // 開き直したときに途中の場面から始まっても、出題の音は鳴らさない。
    if (last.current && last.current !== phase && (phase === "answering" || phase === "poll")) play("question");
    last.current = phase;
  }, [phase]);
  if (status !== "ready" || !view) return <RoomGate path="/projector" code={code} status={status} />;

  return (
    <main className="stage">
      <OfflineBar online={online} />
      {phase !== "lobby" && (
        <header className="stage-bar">
          <Logo />
          {view.round && phase !== "final" && <p>第{view.round.number}問<small> / {view.total}</small></p>}
          {view.round?.isFinal && phase !== "final" && <p className="final-flag">最終問題 得点2倍</p>}
          <p className="stage-code">途中参加 <b>{code}</b></p>
          {!soundReady && <SoundButton />}
        </header>
      )}
      <Scene view={view} code={code} />
      {phase === "lobby" && !soundReady && <SoundButton />}
    </main>
  );
}

const SoundButton = () => <button className="btn sound-on" onClick={enableSound}>音を出す</button>;

/** 長い問題は、小さい文字にして2行に収める。 */
const lengthOf = (text: string) => ([...text].length > 48 ? "long" : [...text].length > 20 ? "middle" : "short");

function Scene({ view, code }: { view: View; code: string }) {
  const { phase, round } = view;
  if (phase === "lobby") return <Lobby view={view} code={code} />;
  if (phase === "ranking") return <Ranking ranking={view.ranking!} />;
  if (phase === "final") return <Final ranking={view.ranking!} />;
  if (phase === "void" || !round) {
    return (
      <section className="notice">
        <h1>この問題は数えません</h1>
        <p>{view.voidReason === "few" ? `自分のことを答えた人が${POLL_MIN}人未満でした。` : ""}次の問題へ進みます。</p>
      </section>
    );
  }
  const key = `${round.id}-${phase}`;
  if (phase === "poll" || phase === "answering") return <Taking key={key} view={view} round={round} />;
  return <Line key={key} round={round} guesses={view.guesses!} />;
}

function Names({ players }: { players: View["players"] }) {
  const size = players.length > 40 ? "s" : players.length > 16 ? "m" : "l";
  return (
    <ul className="names" data-size={size}>
      {players.map(({ id, name, done }) => <li key={id} data-done={done}>{done && "✓ "}{name}</li>)}
    </ul>
  );
}

function Lobby({ view, code }: { view: View; code: string }) {
  return (
    <section className="lobby" data-many={view.playerCount > 40}>
      <div className="lobby-join">
        <Qr value={playerUrl(code)} className="lobby-qr" />
        <p>部屋コード <b>{code}</b></p>
        <p className="lobby-url">{window.location.host + withBase("")}</p>
      </div>
      <div className="lobby-main">
        <Logo as="h1" />
        <p className="lobby-rule">答えは、ぜんぶ数。<br />知らなくても、勘で近ければ得点！</p>
        <h2>参加者 {view.playerCount}人</h2>
        <Names players={view.players} />
      </div>
    </section>
  );
}

/** 回答を受け付けている場面。 */
function Taking({ view, round }: { view: View; round: Round }) {
  const { question } = round;
  const left = useRemaining(round, round.remainingMs);
  const isPoll = view.phase === "poll";
  const seconds = Math.ceil(left / 1000);
  return (
    <section className="taking">
      <div className="taking-head">
        <CategoryTag id={question.category} />
        {isPoll ? <span className="tag">まず、自分のことを答えてください（だれの答えかは出ません）</span> : <MeasureTag measure={question.measure} hint />}
      </div>
      <h1 className="question" data-length={lengthOf(question.text)}>{question.text}</h1>
      <div className="taking-row">
        <p className="blank">{isPoll ? "○ はい　× いいえ" : <><span>？</span>{question.unit}</>}</p>
        <p>答えた人 <b>{round.doneCount}</b> / {view.playerCount}人</p>
      </div>
      <div className="tape" data-short={seconds <= 5}>
        <div className="tape-line" style={{ width: `${Math.min(100, (left / (isPoll ? POLL_MS : ANSWER_MS)) * 100)}%` }} />
        <b>{seconds}<small>秒</small></b>
      </div>
      <Names players={view.players} />
    </section>
  );
}

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 予想を並べる場面と、正解の発表。 */
function Line({ round, guesses }: { round: Round; guesses: Guess[] }) {
  const { question, answer } = round;
  const left = useRemaining(round, answer?.needleMs ?? null);
  const moving = left > 0 && !reduced();
  const wasMoving = useRef(false);
  useEffect(() => {
    if (!moving) {
      if (wasMoving.current) play("answer");
      wasMoving.current = false;
      return;
    }
    wasMoving.current = true;
    const timer = setInterval(() => play("tick"), 140);
    return () => clearInterval(timer);
  }, [moving]);

  const done = answer !== null && !moving;
  return (
    <section className="result">
      <h1 className="question" data-small="true" data-length={lengthOf(question.text)}>{question.text}</h1>
      {guesses.length === 0 && <p className="nobody">だれも答えませんでした</p>}
      <NumberLine round={round} guesses={guesses} moving={moving} />
      <div className="verdict">
        <p className="verdict-answer">正解 <b>{done ? formatNumber(answer.value) : "？"}</b>{question.unit}</p>
        {done ? (
          <>
            <ol className="places">
              {([1, 2, 3] as const).map((place) => {
                const rows = guesses.filter((guess) => guess.place === place);
                const shown = rows.length > 3 ? 2 : rows.length;
                if (rows.length === 0) return null;
                return (
                  <li key={place}>
                    <h2><i>{place}</i>{place === 1 ? "番近い" : "番"} <b>+{rows[0].points}点</b>{rows[0].value === answer.value && " ぴったり！"}</h2>
                    <p>
                      {rows.slice(0, shown).map((guess) => <span key={guess.id}>{guess.name}</span>)}
                      {rows.length > shown && <span>ほか{rows.length - shown}人</span>}
                    </p>
                  </li>
                );
              })}
            </ol>
            <p className="note">{answer.note}</p>
          </>
        ) : (
          <p className="verdict-wait">{answer ? "針が止まるところは…" : `${guesses.length}人の予想が出そろいました`}</p>
        )}
      </div>
    </section>
  );
}

function Ranking({ ranking }: { ranking: Ranked[] }) {
  const top = Math.max(1, ranking[0]?.score ?? 1);
  const rest = ranking.length - RANK_ROWS;
  return (
    <section className="ranking">
      <h1>いまの順位</h1>
      <ol>
        {ranking.slice(0, RANK_ROWS).map(({ id, name, score, rank }) => (
          <li key={id}>
            <span className="rank">{rank}位</span>
            <span className="bar" style={{ "--size": score / top } as CSSProperties}><span>{name}</span></span>
            <b>{score}<small>点</small></b>
          </li>
        ))}
      </ol>
      {rest > 0 && <p className="rest">ほか{rest}人の順位は、手元の画面に出ています</p>}
    </section>
  );
}

function Final({ ranking }: { ranking: Ranked[] }) {
  const others = ranking.filter(({ rank }) => rank > 3);
  return (
    <section className="final">
      <h1>総合結果</h1>
      <ol className="podium">
        {[2, 1, 3].map((place) => {
          const rows = ranking.filter(({ rank }) => rank === place);
          const shown = rows.length > PODIUM_NAMES ? PODIUM_NAMES - 1 : rows.length;
          return (
            <li key={place} data-place={place}>
              {rows.length > 0 && (
                <>
                  <p className="podium-names">
                    {rows.slice(0, shown).map(({ id, name }) => <span key={id}>{name}</span>)}
                    {rows.length > shown && <span>ほか{rows.length - shown}人</span>}
                  </p>
                  <div className="podium-post"><b>{place === 1 ? "優勝" : `${place}位`}</b><span>{rows[0].score}点</span></div>
                </>
              )}
            </li>
          );
        })}
      </ol>
      {others.length > 0 && (
        <p className="rest">
          {others.slice(0, 4).map(({ id, name, rank, score }) => <span key={id}>{rank}位 {name} {score}点</span>)}
          {others.length > 4 && <span>ほか{others.length - 4}人</span>}
        </p>
      )}
    </section>
  );
}
