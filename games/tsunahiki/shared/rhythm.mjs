/** 合図の予定表と、スマホの中での数え方。時刻はどれも「はじめ！」からのミリ秒。 */
import {
  BEAT_WINDOW_MS, BRACE_MS, HOLD_MIN_MS, LEG_MS, OVERTIME_MS, TAPS_PER_SECOND,
} from "./constants.mjs";

/** @typedef {{ duration: number, beats: number[], braces: number[] }} Schedule beats は掛け声の瞬間、braces は「ふんばれ！」の始まり */
/** @typedef {{ t: number, n: number, b: number, g: number, h: number }} Report t までの分。n 普通、b ぴったり、g ふんばれ中の連打、h 長押しのミリ秒 */
/** @typedef {"beat" | "pull" | "brace" | "over" | "off"} Press */

const BRACE_MARGIN_MS = 500;

/**
 * 1本ごとの予定表。掛け声の間隔は1本の中では変えない。「ふんばれ！」は1〜2回で、延長にはない。
 * @param {{ overtime?: boolean, random?: () => number }} [options]
 * @returns {Schedule}
 */
export function makeSchedule({ overtime = false, random = Math.random } = {}) {
  const duration = overtime ? OVERTIME_MS : LEG_MS;
  const step = 2000 + Math.floor(random() * 3) * 200;
  const braces = [];
  if (!overtime) {
    braces.push(8000 + Math.floor(random() * 4000));
    if (random() < 0.5) braces.push(19_000 + Math.floor(random() * 4000));
  }
  const beats = [];
  for (let at = 2000; at <= duration - 1000; at += step) {
    const near = braces.some((from) => at > from - BRACE_MARGIN_MS - BEAT_WINDOW_MS && at < from + BRACE_MS + BRACE_MARGIN_MS);
    if (!near) beats.push(at);
  }
  return { duration, beats, braces };
}

/** @param {Schedule} schedule @param {number} t */
export const isBeat = ({ beats }, t) => beats.some((at) => Math.abs(t - at) <= BEAT_WINDOW_MS);
/** @param {Schedule} schedule @param {number} t */
export const isBrace = ({ braces }, t) => braces.some((at) => t >= at && t < at + BRACE_MS);

/** from から to までに、少しでもかかる掛け声の数。 @param {Schedule} schedule @param {number} from @param {number} to */
export const beatsBetween = ({ beats }, from, to) =>
  beats.filter((at) => at - BEAT_WINDOW_MS <= to && at + BEAT_WINDOW_MS >= from).length;
/** from から to までのうち「ふんばれ！」の長さ。 @param {Schedule} schedule @param {number} from @param {number} to */
export const braceBetween = ({ braces }, from, to) =>
  braces.reduce((sum, at) => sum + Math.max(0, Math.min(to, at + BRACE_MS) - Math.max(from, at)), 0);
/** その長さの間に数えられる連打の上限。 @param {number} ms */
export const tapLimit = (ms) => TAPS_PER_SECOND * Math.ceil(Math.max(0, ms) / 1000);

/** スマホの中で、押した時刻だけから数える。通信の遅れは入らない。 */
export class PullCounter {
  /** @param {Schedule} schedule */
  constructor(schedule) {
    this.schedule = schedule;
    /** 直近1秒に数えた時刻。 @type {number[]} */
    this.recent = [];
    /** 長押しの始まりと、どこまで数えたか。押していなければ null。 @type {{ since: number, counted: number } | null} */
    this.held = null;
    this.reset();
  }

  reset() {
    this.n = this.b = this.g = this.h = 0;
  }

  /** 指が触れたとき。何として数えたかを返す。 @param {number} t @returns {Press} */
  press(t) {
    // 別の指で押し直したら、長押しは数え直す。長押ししながらの連打を防ぐ。
    this.release(t);
    this.held = { since: t, counted: t };
    if (t < 0 || t >= this.schedule.duration) return "off";
    this.recent = this.recent.filter((at) => at > t - 1000);
    if (this.recent.length >= TAPS_PER_SECOND) return "over";
    this.recent.push(t);
    if (isBrace(this.schedule, t)) {
      this.g++;
      return "brace";
    }
    if (isBeat(this.schedule, t)) {
      this.b++;
      return "beat";
    }
    this.n++;
    return "pull";
  }

  /** 全部の指が離れたとき。 @param {number} t */
  release(t) {
    this.countHold(t);
    this.held = null;
  }

  /** いま、長押しとして数えているか。 @param {number} t */
  isHolding(t) {
    return this.held !== null && t - this.held.since >= HOLD_MIN_MS;
  }

  /** @param {number} t */
  countHold(t) {
    if (!this.held || !this.isHolding(t)) return;
    this.h += braceBetween(this.schedule, this.held.counted, t);
    this.held.counted = t;
  }

  /** 前に取り出してからの分をまとめる。 @param {number} now @returns {Report} */
  take(now) {
    const t = Math.min(now, this.schedule.duration);
    this.countHold(t);
    const report = { t: Math.round(t), n: this.n, b: this.b, g: this.g, h: Math.round(this.h) };
    this.reset();
    return report;
  }
}
