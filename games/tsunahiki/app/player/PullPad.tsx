import { useEffect, useEffectEvent, useRef, useState } from "react";
import { RhythmLane } from "@/app/components/RhythmLane";
import { TeamMark } from "@/app/components/TeamMark";
import { useCue, useElapsed, useFrame, useSecondsLeft, type Cue } from "@/app/lib/clock";
import { BEAT_POWER, TAPS_PER_SECOND, TEAM_NAMES } from "@/shared/constants.mjs";
import { PullCounter, type Press } from "@/shared/rhythm.mjs";
import type { Leg, Team } from "@/shared/types";

const LABELS: Record<Cue["kind"], { main: string; sub: string }> = {
  wait: { main: "…", sub: "まもなく始まります" },
  count: { main: "", sub: "「はじめ！」で連打" },
  pull: { main: "引く！", sub: "連打" },
  beat: { main: "オーエス！", sub: `いま押すと力${BEAT_POWER}倍` },
  soon: { main: "引く！", sub: "つぎは長押し！" },
  brace: { main: "ふんばれ！", sub: "押したまま はなさない" },
  over: { main: "そこまで！", sub: "指をはなしてください" },
};
const POPS: Record<Press, string> = { beat: `ぴったり ×${BEAT_POWER}`, pull: "+1", brace: "", over: "速すぎ！", off: "" };

/** 大きな「引く」ボタン。押した時刻はこの端末の中だけで判定し、まとめて送る。 */
export function PullPad({ leg, team, act }: {
  leg: Leg; team: Team; act: (type: string, payload: object) => Promise<unknown>;
}) {
  const elapsed = useElapsed(leg);
  const cue = useCue(leg, elapsed);
  const left = useSecondsLeft(leg, elapsed);
  // このボタンは1本ごとに作り直すので、予定表は途中で変わらない。
  const [counter] = useState(() => new PullCounter(leg));
  const fingers = useRef(new Set<number | string>());
  const [press, setPress] = useState<{ id: number; kind: Press; x: number; y: number } | null>(null);
  const [beats, setBeats] = useState(0);
  const [holding, setHolding] = useState(false);

  function down(finger: number | string, x: number, y: number) {
    fingers.current.add(finger);
    const kind = counter.press(elapsed());
    if (kind === "beat") setBeats((count) => count + 1);
    setPress((last) => ({ id: (last?.id ?? 0) + 1, kind, x, y }));
  }
  function up(finger: number | string) {
    if (!fingers.current.delete(finger) || fingers.current.size > 0) return;
    counter.release(elapsed());
  }

  useFrame(() => setHolding(cue.kind === "brace" && counter.isHolding(elapsed())));

  // 全員が同じ瞬間に送らないよう、最初の1回をばらけさせる。時間になったら、残りをすぐに送る。
  const sendReport = useEffectEvent((state: { next: number; quiet: boolean; done: boolean }) => {
    const t = elapsed();
    const ended = t >= leg.duration;
    if (t <= 0 || state.done || (!ended && t < state.next)) return;
    state.next = t + leg.reportMs;
    state.done = ended;
    const report = counter.take(t);
    const quiet = !report.n && !report.b && !report.g && !report.h;
    // 手を止めたことは1回だけ知らせる。長押しを離したと伝えるために要る。
    if (!quiet || !state.quiet) void act("pull", { legId: leg.id, ...report });
    state.quiet = quiet;
  });
  useEffect(() => {
    const state = { next: Math.random() * leg.reportMs, quiet: true, done: false };
    const timer = setInterval(() => sendReport(state), 50);
    return () => clearInterval(timer);
  }, [leg.id, leg.reportMs]);

  useEffect(() => {
    // 振動は、指で触れたことのない画面では断られる。使えなくても困らない。
    if (cue.kind === "beat") navigator.vibrate?.(60);
    if (cue.kind === "brace") navigator.vibrate?.([120, 60, 120]);
  }, [cue]);

  const label = LABELS[cue.kind];
  const lead = team === "red" ? leg.pos : -leg.pos;
  return (
    <main className="pad" data-team={team}>
      <header className="pad-head">
        <TeamMark team={team} />
        <strong>{TEAM_NAMES[team]}</strong>
        <span className="pad-kind">{leg.kind === "practice" ? "練習" : leg.overtime ? "延長" : "試合"}</span>
        <span className="pad-time">あと<b>{left}</b>秒</span>
      </header>
      {leg.kind === "match" && (
        <div className="pad-rope" role="img" aria-label={lead > 0 ? "勝っています" : lead < 0 ? "負けています" : "まんなか"}>
          <TeamMark team="red" />
          <span className="pad-track"><i style={{ left: `${50 - leg.pos * 50}%` }} /></span>
          <TeamMark team="white" />
        </div>
      )}
      <RhythmLane leg={leg} elapsed={elapsed} />
      <button
        className="pull"
        data-cue={cue.kind}
        data-holding={holding}
        aria-label={`${label.main || cue.n} ${label.sub}`}
        onPointerDown={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          // 指がボタンの外へずれても、離したことが分かるようにする。
          event.currentTarget.setPointerCapture(event.pointerId);
          down(event.pointerId, event.clientX - box.left, event.clientY - box.top);
        }}
        onPointerUp={(event) => up(event.pointerId)}
        onPointerCancel={(event) => up(event.pointerId)}
        onLostPointerCapture={(event) => up(event.pointerId)}
        onKeyDown={(event) => {
          if (event.repeat || (event.key !== " " && event.key !== "Enter")) return;
          event.preventDefault();
          const box = event.currentTarget.getBoundingClientRect();
          down(event.key, box.width / 2, box.height / 3);
        }}
        onKeyUp={(event) => up(event.key)}
        onBlur={() => {
          fingers.current.clear();
          counter.release(elapsed());
        }}
        onContextMenu={(event) => event.preventDefault()}
      >
        <span className="pull-main">{cue.kind === "count" ? cue.n : label.main}</span>
        <span className="pull-sub">{holding ? "いいぞ！そのまま！" : label.sub}</span>
        {press && (
          <span key={press.id} className="pop" data-kind={press.kind}>
            <i style={{ left: press.x, top: press.y }} />
            <b>{cue.kind === "count" ? "まだだよ" : POPS[press.kind]}</b>
          </span>
        )}
      </button>
      <footer className="pad-foot">
        <span>ぴったり <b>{beats}</b>回</span>
        <span>数えるのは1秒{TAPS_PER_SECOND}回まで</span>
      </footer>
    </main>
  );
}
