"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { generationLabel } from "@/app/components/generations";
import { Check, Logo, Maru } from "@/app/components/Marks";
import { PLACES } from "@/app/components/places";
import { Qr } from "@/app/components/Qr";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { Ruby } from "@/app/components/Ruby";
import { playerUrl, useOrigin } from "@/app/lib/browser";
import { useRoom } from "@/app/lib/useRoom";
import { stripRuby } from "@/shared/ruby.mjs";
import type { ProjectorView, Ranked } from "@/shared/types";
import { CountUp } from "./CountUp";
import { enableSound, play, useSoundReady } from "./sound";

const NAMES_PER_PLACE = 6;
const RANKING_ROWS = 10;
const FINAL_NAMES = 8;

export function ProjectorScreen({ code }: { code: string }) {
  const { status, online, view } = useRoom("projector", code);
  const soundReady = useSoundReady();
  const phase = view?.phase;
  const lastPhase = useRef(phase);

  useEffect(() => {
    // 開き直したときに途中の画面から始まっても、出題の音は鳴らさない。
    if (phase === "answering" && lastPhase.current && lastPhase.current !== "answering") play("question");
    lastPhase.current = phase;
  }, [phase]);

  if (!code || status !== "ready" || !view) return <RoomGate path="/projector" code={code} status={status} />;
  return (
    <main className="stage" data-phase={view.phase}>
      <OfflineBar online={online} />
      {view.phase !== "lobby" && <TopBar view={view} />}
      <Scene view={view} />
      {!soundReady && (
        <button className="btn btn-main sound-on" onClick={enableSound}>
          音を出す
        </button>
      )}
    </main>
  );
}

function TopBar({ view }: { view: ProjectorView }) {
  const { round } = view;
  return (
    <header className="stage-bar">
      <Logo />
      {round && (
        <p className="stage-number">
          第{round.number}問
          <small> / {view.totalRounds}</small>
        </p>
      )}
      {round?.isFinal && (
        <p className="final-flag">
          最終問題 得点2倍
        </p>
      )}
      <p className="stage-code">
        途中参加 <b>{view.code}</b>
      </p>
    </header>
  );
}

function Scene({ view }: { view: ProjectorView }) {
  switch (view.phase) {
    case "lobby":
      return <Lobby view={view} />;
    case "answering":
      return <Answering view={view} />;
    case "closed":
      return (
        <section className="closed">
          <h1>締め切り</h1>
          <Topic text={view.round!.topicText} />
          <p className="closed-ask">
            YESは何人？
          </p>
        </section>
      );
    case "reveal_count":
      return (
        <section className="reveal-count">
          <Topic text={view.round!.topicText} />
          <CountUp key={view.round!.id} yes={view.yesCount!} total={view.round!.answeredCount} />
        </section>
      );
    case "reveal_winners":
      return <Winners view={view} />;
    case "reveal_generations":
      return <Generations view={view} />;
    case "ranking":
      return (
        <section className="ranking">
          <h1>ランキング</h1>
          <RankingList rows={view.ranking!.slice(0, RANKING_ROWS)} />
          <Rest count={view.ranking!.length - RANKING_ROWS} />
        </section>
      );
    case "final_third":
      return <FinalPlace key={view.phase} rank={3} ranking={view.ranking!} />;
    case "final_second":
      return <FinalPlace key={view.phase} rank={2} ranking={view.ranking!} />;
    case "finished":
      return <Finished ranking={view.ranking!} />;
  }
}

function Topic({ text }: { text: string }) {
  const length = [...stripRuby(text)].length;
  const size = length <= 10 ? 9 : length <= 22 ? 7.4 : length <= 30 ? 6 : length <= 42 ? 5 : 4.2;
  return (
    <p className="stage-topic" style={{ "--topic": size } as CSSProperties}>
      <Ruby text={text} />
    </p>
  );
}

function NameTags({ players }: { players: ProjectorView["players"] }) {
  const count = players.length;
  return (
    <ul className="tags" data-size={count > 40 ? "xs" : count > 24 ? "s" : count > 12 ? "m" : "l"}>
      {players.map((player) => (
        <li key={player.id} data-answered={player.answered}>
          {player.answered && <Check label="回答済み" />}
          <span className="tag-name">{player.name}</span>
        </li>
      ))}
    </ul>
  );
}

function Lobby({ view }: { view: ProjectorView }) {
  const origin = useOrigin();
  return (
    <section className="lobby">
      <div className="lobby-title">
        <Logo as="h1" />
        <p>
          YESの人数を当てるゲーム
        </p>
      </div>
      <div className="lobby-join">
        {origin && <Qr value={playerUrl(origin, view.code)} className="lobby-qr" />}
        <p>
          スマホで読み取って参加
        </p>
        <p className="lobby-code">
          部屋コード
          <b>{view.code}</b>
        </p>
        <p className="lobby-host">{origin.replace(/^https?:\/\//, "")}</p>
      </div>
      <div className="lobby-players">
        <p className="lobby-count">
          現在 {view.playerCount}人
        </p>
        <NameTags players={view.players} />
      </div>
    </section>
  );
}

function Answering({ view }: { view: ProjectorView }) {
  const round = view.round!;
  return (
    <section className="answering">
      <Topic text={round.topicText} />
      <div className="answering-status">
        <p>
          回答した人
          <b>{round.answeredCount}</b>
          <span>
            / {view.playerCount}人
          </span>
        </p>
        <NameTags players={view.players} />
      </div>
    </section>
  );
}

function Winners({ view }: { view: ProjectorView }) {
  const winners = view.winners!;
  return (
    <section className="winners">
      <Answer yes={view.yesCount!} />
      <div className="places">
        {PLACES.map(({ id, label }) => {
          const rows = winners.filter((winner) => winner.place === id);
          // 「ほか○人」も1人分の場所を使うので、入りきらないときは1人減らす。
          const shown = rows.length > NAMES_PER_PLACE ? NAMES_PER_PLACE - 1 : rows.length;
          return (
            <div key={id} className="place" data-place={id}>
              <h2 className="place-title">
                {label}
                {rows[0] && (
                  <b>
                    +{rows[0].points}点
                  </b>
                )}
              </h2>
              {rows.length > 0 ? (
                <ul>
                  {rows.slice(0, shown).map((winner) => (
                    <li key={winner.id}>
                      <span className="tag-name">{winner.name}</span>
                      {id !== "exact" && (
                        <small>
                          {winner.guess}人
                        </small>
                      )}
                    </li>
                  ))}
                  {rows.length > shown && (
                    <li className="more">
                      他{rows.length - shown}人
                    </li>
                  )}
                </ul>
              ) : (
                <p>該当者なし</p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Answer({ yes }: { yes: number }) {
  return (
    <div className="answer">
      <Maru className="answer-ring" />
      <p>
        <span>YESは</span>
        <b>{yes}</b>
        <span>
          人
        </span>
      </p>
    </div>
  );
}

function Generations({ view }: { view: ProjectorView }) {
  const { groups } = view.generations!;
  return (
    <section className="generations">
      <h1>
        世代別のYES
      </h1>
      <Topic text={view.round!.topicText} />
      {groups ? (
        <ul>
          {groups.map((group) => {
            const percent = Math.round((group.yes / group.total) * 100);
            return (
              <li key={group.generations.join()}>
                <h2>
                  {generationLabel(group.generations)}
                </h2>
                <div className="bar" aria-hidden="true">
                  <span style={{ width: `${percent}%` }} />
                </div>
                <p>
                  <b>{percent}%</b>
                  <span>
                    {group.total}人中 {group.yes}人
                  </span>
                </p>
              </li>
            );
          })}
        </ul>
      ) : (
        <Center>
          人数が少ないため非表示
        </Center>
      )}
    </section>
  );
}

const Center = ({ children }: { children: ReactNode }) => <p className="center-note">{children}</p>;

function RankingList({ rows }: { rows: Ranked[] }) {
  return (
    <ol className="rank-list">
      {rows.map((row) => (
        <li key={row.id} data-rank={row.rank}>
          <span className="rank-number">
            {row.rank}位
          </span>
          <span className="tag-name">{row.name}</span>
          <b>
            {row.score}
            <small>
              点
            </small>
          </b>
        </li>
      ))}
    </ol>
  );
}

function Rest({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <p className="rank-rest">
      他{count}人の順位は、スマホで確認できます
    </p>
  );
}

/** 最終結果の途中。3位と2位を1場面ずつ出す。 */
function FinalPlace({ rank, ranking }: { rank: number; ranking: Ranked[] }) {
  const rows = ranking.filter((row) => row.rank === rank);
  const shown = rows.length > FINAL_NAMES ? FINAL_NAMES - 1 : rows.length;
  return (
    <section className="final-place">
      <h1>{rank}位</h1>
      {rows[0] ? (
        <div className="final-body">
          <ul data-size={rows.length > 4 ? "s" : rows.length > 2 ? "m" : "l"}>
            {rows.slice(0, shown).map((row) => (
              <li key={row.id}>{row.name}</li>
            ))}
            {rows.length > shown && <li>他{rows.length - shown}人</li>}
          </ul>
          <p className="champion-score">
            <b>{rows[0].score}</b>点
          </p>
        </div>
      ) : (
        <p>該当者なし</p>
      )}
    </section>
  );
}

function Finished({ ranking }: { ranking: Ranked[] }) {
  const top = ranking.filter((row) => row.rank === 1);
  const others = ranking.slice(top.length, top.length + 6);
  const names = top.slice(0, 4);
  return (
    <section className="finished">
      <div className="champion">
        <h1>
          優勝
        </h1>
        <ul data-many={top.length > 2}>
          {names.map((row) => (
            <li key={row.id}>{row.name}</li>
          ))}
        </ul>
        {top.length > names.length && (
          <p>
            他{top.length - names.length}人
          </p>
        )}
        {top[0] && (
          <p className="champion-score">
            <b>{top[0].score}</b>
            点
          </p>
        )}
      </div>
      <div className="finished-list">
        <h2>
          最終結果
        </h2>
        <RankingList rows={others} />
        <Rest count={ranking.length - top.length - others.length} />
      </div>
    </section>
  );
}
