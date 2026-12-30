import { useSyncExternalStore } from "react";

/** 大画面の効果音。音のファイルは使わず、その場で合成する。 */
let audio: AudioContext | null = null;
const listeners = new Set<() => void>();

export function enableSound() {
  audio ??= new AudioContext();
  void audio.resume();
  listeners.forEach((listener) => listener());
  play("tick");
}

export const useSoundReady = () =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, () => audio !== null);

/** [高さHz, 始まり秒, 長さ秒] */
const SOUNDS = {
  tick: [[660, 0, 0.12]],
  start: [[1320, 0, 0.4]],
  done: [[880, 0, 0.07], [1175, 0.07, 0.1]],
  close: [[440, 0, 0.15], [330, 0.15, 0.3]],
  result: [[523, 0, 0.12], [659, 0.12, 0.12], [784, 0.24, 0.12], [1047, 0.36, 0.35]],
  final: [[523, 0, 0.18], [523, 0.2, 0.08], [523, 0.3, 0.08], [698, 0.4, 0.2], [880, 0.62, 0.2], [1047, 0.84, 0.6]],
} satisfies Record<string, [number, number, number][]>;

export function play(name: keyof typeof SOUNDS) {
  if (!audio) return;
  for (const [pitch, start, length] of SOUNDS[name]) {
    const at = audio.currentTime + start;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.type = "square";
    tone.frequency.value = pitch;
    volume.gain.setValueAtTime(0.08, at);
    volume.gain.exponentialRampToValueAtTime(0.001, at + length);
    tone.connect(volume).connect(audio.destination);
    tone.start(at);
    tone.stop(at + length);
  }
}
