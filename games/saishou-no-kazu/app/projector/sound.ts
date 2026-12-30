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

/** 琴のように、鳴ってから静かに消える音。 */
function pluck(hz: number, at = 0, length = 0.8, volume = 0.3) {
  if (!audio) return;
  const start = audio.currentTime + at;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = "triangle";
  oscillator.frequency.value = hz;
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + length);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start(start);
  oscillator.stop(start + length);
}

const SOUNDS = {
  notice: () => [294, 392, 440].forEach((hz, i) => pluck(hz, i * 0.13, 1.1)),
  hurry: () => pluck(587, 0, 0.12, 0.12),
  empty: () => pluck(180, 0, 0.1, 0.15),
  clash: () => [110, 104, 78].forEach((hz, i) => pluck(hz, i * 0.05, 0.45, 0.45)),
  alone: () => [587, 880].forEach((hz, i) => pluck(hz, i * 0.1, 1)),
  win: () => [294, 392, 440, 587, 784].forEach((hz, i) => pluck(hz, i * 0.12, 1.5)),
};

/** 鳴らせないときは何もしない（あとからまとめて鳴り出さないようにする）。 */
export function play(name: keyof typeof SOUNDS) {
  if (isReady()) SOUNDS[name]();
}
