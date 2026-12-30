import { useSyncExternalStore } from "react";

/** 効果音は、その場で合成する。「音を出す」を押すまで鳴らさない。 */
let context: AudioContext | null = null;
const listeners = new Set<() => void>();

export function enableSound() {
  context ??= new AudioContext();
  void context.resume();
  play("question");
  listeners.forEach((listener) => listener());
}

export const useSoundReady = () =>
  useSyncExternalStore((listener) => (listeners.add(listener), () => void listeners.delete(listener)), () => context !== null);

function tone(frequency: number, at: number, length: number, volume = 0.15, type: OscillatorType = "triangle") {
  if (!context) return;
  const start = context.currentTime + at;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + length);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + length);
}

export function play(name: "question" | "tick" | "answer") {
  if (name === "question") [660, 880].forEach((f, i) => tone(f, i * 0.12, 0.25));
  if (name === "tick") tone(1400, 0, 0.04, 0.06, "square");
  if (name === "answer") [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.5));
}
