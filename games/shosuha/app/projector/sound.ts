import { useSyncExternalStore } from "react";

/** 大画面だけで鳴らす効果音。素材は使わず、その場で合成する。 */
let audio: AudioContext | null = null;
const listeners = new Set<() => void>();

const isReady = () => audio?.state === "running";

export function useSoundReady() {
  return useSyncExternalStore((notify) => {
    listeners.add(notify);
    return () => listeners.delete(notify);
  }, isReady);
}

/** ブラウザは、画面を一度操作するまで音を止めている。 */
export function enableSound() {
  if (!audio) {
    audio = new AudioContext();
    audio.onstatechange = () => listeners.forEach((notify) => notify());
  }
  void audio.resume();
}

type Note = { hz: number; to?: number; at?: number; length?: number; volume?: number; wave?: OscillatorType };

function note({ hz, to = hz, at = 0, length = 0.12, volume = 0.18, wave = "square" }: Note) {
  if (!audio) return;
  const start = audio.currentTime + at;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = wave;
  oscillator.frequency.setValueAtTime(hz, start);
  oscillator.frequency.exponentialRampToValueAtTime(to, start + length);
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + length);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start(start);
  oscillator.stop(start + length);
}

const SOUNDS = {
  gong: () => [
    note({ hz: 660, length: 0.5, wave: "triangle", volume: 0.35 }),
    note({ hz: 880, at: 0.14, length: 0.7, wave: "triangle", volume: 0.35 }),
  ],
  second: () => note({ hz: 1200, length: 0.05, volume: 0.1 }),
  roll: () => {
    for (let i = 0; i < 26; i++) note({ hz: 95, to: 60, at: i * 0.09, length: 0.08, volume: 0.1 + i * 0.01, wave: "triangle" });
  },
  count: () => note({ hz: 520, to: 640, length: 0.05, volume: 0.09 }),
  fall: () => [
    note({ hz: 420, to: 40, length: 1, volume: 0.16, wave: "sawtooth" }),
    note({ hz: 90, to: 30, at: 0.85, length: 0.7, volume: 0.5, wave: "triangle" }),
  ],
  safe: () => [523, 659].map((hz, i) => note({ hz, at: i * 0.14, length: 0.3, wave: "triangle", volume: 0.3 })),
  win: () => [523, 523, 523, 659, 784, 1047].map((hz, i) => note({ hz, at: [0, 0.13, 0.26, 0.4, 0.56, 0.72][i], length: i === 5 ? 1.2 : 0.2, volume: 0.16 })),
};

/** 鳴らせないときは何もしない（あとからまとめて鳴り出さないようにする）。 */
export function play(name: keyof typeof SOUNDS) {
  if (isReady()) SOUNDS[name]();
}
