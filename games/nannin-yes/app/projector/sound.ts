"use client";

import { useSyncExternalStore } from "react";

/** 大画面だけで鳴らす効果音。差し替えるときは public/audio の同じ名前のファイルを置き換える。 */
const FILES = {
  question: "/audio/question.mp3",
  roll: "/audio/drumroll.mp3",
  rollEnd: "/audio/drumroll-end.mp3",
};
type SoundName = keyof typeof FILES;

let context: AudioContext | null = null;
const buffers = new Map<SoundName, AudioBuffer>();
const listeners = new Set<() => void>();

function getContext() {
  if (context) return context;
  const created = new AudioContext();
  context = created;
  created.onstatechange = () => listeners.forEach((notify) => notify());
  for (const name of Object.keys(FILES) as SoundName[]) {
    fetch(`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${FILES[name]}`)
      .then((response) => {
        if (!response.ok) throw new Error(`${response.status}`);
        return response.arrayBuffer();
      })
      .then((data) => created.decodeAudioData(data))
      .then((buffer) => buffers.set(name, buffer))
      .catch((error) => console.warn(`効果音を読み込めません: ${FILES[name]}`, error));
  }
  return created;
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  getContext();
  return () => {
    listeners.delete(notify);
  };
}

/** ブラウザは、画面を一度操作するまで音を止めている。鳴らせる状態なら true。 */
export function useSoundReady() {
  return useSyncExternalStore(subscribe, () => context?.state === "running", () => true);
}

export function enableSound() {
  void getContext().resume();
}

/** 鳴らせないときは何もしない（あとからまとめて鳴り出さないようにする）。返り値で止められる。 */
export function play(name: SoundName) {
  const buffer = buffers.get(name);
  if (!context || context.state !== "running" || !buffer) return () => {};
  const audio = context;
  const source = audio.createBufferSource();
  const gain = audio.createGain();
  source.buffer = buffer;
  source.connect(gain).connect(audio.destination);
  source.start();
  return () => {
    // 急に切ると雑音になるので、短く絞ってから止める。
    gain.gain.setTargetAtTime(0, audio.currentTime, 0.02);
    source.stop(audio.currentTime + 0.12);
  };
}
