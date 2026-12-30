import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { BEAT_WINDOW_MS, BRACE_MS } from "@/shared/constants.mjs";
import type { Leg } from "@/shared/types";

export const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)");

/**
 * 「はじめ！」からの時間を、この端末の時計で数える関数を返す。
 * 届くまでの遅れの分だけ基準が後ろへずれるので、同じ1本の中では、一番早く届いた知らせに合わせる。
 */
export function useElapsed(leg: Leg) {
  const base = useRef({ id: 0, at: 0 });
  useEffect(() => {
    const at = performance.now() - leg.elapsed;
    base.current = { id: leg.id, at: base.current.id === leg.id ? Math.min(base.current.at, at) : at };
  }, [leg]);
  return useCallback(() => (base.current.id ? performance.now() - base.current.at : -Infinity), []);
}

/** 画面を描くたびに呼ぶ。 */
export function useFrame(draw: (now: number) => void) {
  const latest = useEffectEvent(draw);
  useEffect(() => {
    let frame = requestAnimationFrame(function loop(now) {
      latest(now);
      frame = requestAnimationFrame(loop);
    });
    return () => cancelAnimationFrame(frame);
  }, []);
}

/** いま何をする時か。 */
export type Cue = { kind: "wait" | "count" | "pull" | "beat" | "soon" | "brace" | "over"; n: number };

/** 「ふんばれ！」を前もって知らせる時間。 */
const SOON_MS = 1200;

export function cueAt({ duration, beats, braces }: Leg, t: number): Cue {
  if (t === -Infinity) return { kind: "wait", n: 0 };
  if (t < 0) return { kind: "count", n: Math.ceil(-t / 1000) };
  if (t >= duration) return { kind: "over", n: 0 };
  const brace = braces.find((at) => t >= at - SOON_MS && t < at + BRACE_MS);
  if (brace !== undefined && t >= brace) return { kind: "brace", n: brace };
  const beat = beats.find((at) => Math.abs(t - at) <= BEAT_WINDOW_MS);
  if (beat !== undefined) return { kind: "beat", n: beat };
  if (brace !== undefined) return { kind: "soon", n: brace };
  return { kind: "pull", n: 0 };
}

/** 合図が切り替わったときだけ描き直す。 */
export function useCue(leg: Leg, elapsed: () => number) {
  const [cue, setCue] = useState<Cue>({ kind: "wait", n: 0 });
  useFrame(() => {
    const next = cueAt(leg, elapsed());
    if (next.kind !== cue.kind || next.n !== cue.n) setCue(next);
  });
  return cue;
}

/** 残り秒。始まる前は1本の長さ。 */
export function useSecondsLeft(leg: Leg, elapsed: () => number) {
  const [left, setLeft] = useState(Math.ceil(leg.duration / 1000));
  useFrame(() => {
    const t = Math.min(leg.duration, Math.max(0, elapsed()));
    setLeft(Math.ceil((leg.duration - t) / 1000));
  });
  return left;
}
