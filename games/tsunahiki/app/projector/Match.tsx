import { useEffect } from "react";
import { RhythmLane } from "@/app/components/RhythmLane";
import { TeamName } from "@/app/components/TeamMark";
import { useCue, useElapsed, useSecondsLeft, type Cue } from "@/app/lib/clock";
import { TEAMS } from "@/shared/constants.mjs";
import type { Leg, PerTeam, Views } from "@/shared/types";
import { Field } from "./Field";
import { hitsOf, type Sound } from "./sound";

const CALLS: Record<Cue["kind"], { main: string; sub: string }> = {
  wait: { main: "", sub: "" },
  count: { main: "", sub: "スマホをかまえて！" },
  pull: { main: "引けー！", sub: "とにかく連打" },
  beat: { main: "オーエス！", sub: "いま押すと3倍" },
  soon: { main: "引けー！", sub: "つぎは長押し！" },
  brace: { main: "ふんばれ！", sub: "連打をやめて長押し" },
  over: { main: "そこまで！", sub: "" },
};

/** 予定の音を、少し先の分まで順に予約する。画面の描画が遅れても、拍がずれない。 */
function useMatchSound(leg: Leg, elapsed: () => number, sound: Sound | null) {
  useEffect(() => {
    if (!sound) return;
    // 音を出した時点より前の分は鳴らさない。
    let from = Math.max(-3100, elapsed());
    const hits = hitsOf(leg);
    const timer = setInterval(() => {
      const now = elapsed();
      const until = now + 150;
      for (const { at, kind } of hits) if (at > from && at <= until) sound.hit(kind, (at - now) / 1000);
      from = Math.max(from, until);
    }, 50);
    return () => clearInterval(timer);
    // leg は毎秒何度も届く。同じ1本の予定は変わらないので、id が変わったときだけ予約し直す。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leg.id, elapsed, sound]);
}

export function Match({ view, leg, counts, sound }: {
  view: Views["projector"]; leg: Leg; counts: PerTeam<number>; sound: Sound | null;
}) {
  const elapsed = useElapsed(leg);
  const cue = useCue(leg, elapsed);
  const left = useSecondsLeft(leg, elapsed);
  useMatchSound(leg, elapsed, sound);
  const call = CALLS[cue.kind];
  const title = leg.kind === "practice" ? "練習（綱は動きません）" : leg.overtime ? "延長戦！" : view.target === 1 ? "一本勝負" : `${view.legNo}本目`;
  return (
    <>
      <Field counts={counts} leg={leg} elapsed={elapsed} />
      <header className="hud">
        {TEAMS.map((team) => (
          <div key={team} className="hud-team" data-team={team}>
            <TeamName team={team} />
            <div className="hud-score">
              {leg.kind === "practice" ? "練習中" : Array.from({ length: view.target }, (_, i) => <i key={i} data-won={i < view.score[team]}>{i < view.score[team] ? "勝" : ""}</i>)}
              {cue.kind === "brace" && <span className="hud-hold">ふんばり <b>{Math.round(leg.hold[team] * 100)}</b>%</span>}
            </div>
          </div>
        ))}
        <div className="hud-time" data-last={left <= 5}>
          <span>{title}</span>
          <b>{left}</b>
        </div>
      </header>
      <RhythmLane leg={leg} elapsed={elapsed} />
      <div className="call" data-cue={cue.kind} key={`${cue.kind}${cue.n}`}>
        <strong>{cue.kind === "count" ? cue.n : call.main}</strong>
        <span>{call.sub}</span>
      </div>
    </>
  );
}
