import { useSyncExternalStore } from "react";
import { withBase } from "./browser";

/** on は鳴る。blocked は、ブラウザが最初の操作を待って止めている。muted は、人が消音にした。 */
export type SoundStatus = "on" | "blocked" | "muted";
/** 1つの場面の音。素材のファイルには手を加えず、鳴らすときに整える。時間は秒。 */
export type Clip = {
  /** public/ のファイル。/ で始める */
  src: string;
  volume?: number;
  /** 頭の無音を飛ばす位置 */
  from?: number;
  /** ここまでで消す。省くと最後まで鳴らす */
  length?: number;
  /** 速さ。高さも変わる */
  rate?: number;
  /** 呼ばれてから鳴り始めるまで */
  delay?: number;
};
export type Sound<Name extends string = string> = ReturnType<typeof createSound<Name>>;

/** 途中で消すときに、音を絞る時間。急に切ると雑音になる。 */
const FADE = 0.15;
const GESTURES = ["pointerdown", "pointerup", "click", "keydown"] as const;

/**
 * 大画面の音の出口。はじめから鳴る状態にし、ブラウザに止められたら、画面への最初の操作で鳴るようにする。
 * 音を使う画面で useStatus を呼ぶまでは何も作らないので、参加者のスマホでは動かない。
 * @param name ゲーム名。消音の選択を、同じアドレスのほかのゲームと混ぜないために使う
 * @param clips 場面の名前 → 音
 */
export function createSound<Name extends string = never>(name: string, clips = {} as Record<Name, Clip>) {
  const mutedKey = `${name}:muted`;
  const listeners = new Set<() => void>();
  let output: GainNode | null = null;
  let muted = false;
  const buffers = new Map<string, AudioBuffer>();
  /** 場面ごとの、いま鳴っている音を止める処理。 */
  const playing = new Map<Name, (at: number) => void>();

  const notify = () => listeners.forEach((listener) => listener());
  const isRunning = () => output?.context.state === "running";
  const resume = () => {
    // 止められている間の resume は、許されるまで返事が来ないことがある。待たずに statechange で知る。
    if (!isRunning()) void (output?.context as AudioContext | undefined)?.resume().catch(() => {});
  };

  function open() {
    if (output) return;
    const context = new AudioContext();
    muted = readMuted(mutedKey);
    output = new GainNode(context, { gain: muted ? 0 : 1 });
    output.connect(context.destination);
    context.onstatechange = notify;
    for (const src of new Set(Object.values<Clip>(clips).map((clip) => clip.src))) void load(src);
  }

  async function load(src: string) {
    try {
      const response = await fetch(withBase(src));
      if (!response.ok) throw new Error(String(response.status));
      // 復号だけに使う。音が止められている間も、先に用意しておける。
      buffers.set(src, await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await response.arrayBuffer()));
    } catch (error) {
      console.warn(`効果音を読み込めません: ${src}`, error);
    }
  }

  function subscribe(listener: () => void) {
    open();
    resume();
    if (listeners.size === 0) GESTURES.forEach((type) => window.addEventListener(type, resume, true));
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) GESTURES.forEach((type) => window.removeEventListener(type, resume, true));
    };
  }

  const getStatus = (): SoundStatus => (muted ? "muted" : isRunning() ? "on" : "blocked");

  return {
    /** 大画面で必ず1回は呼ぶ。呼んだ画面だけで音が使える。 */
    useStatus: () => useSyncExternalStore(subscribe, getStatus),
    /**
     * 鳴らす。返り値で止められる。鳴らせないときは、あとからまとめて鳴り出さないように、その音を捨てる。
     * 同じ場面の音が残っていれば、重ねずに置き換える。
     * @param later あと何秒で鳴らすか
     */
    play(key: Name, later = 0): () => void {
      const { src, volume = 1, from = 0, length, rate = 1, delay = 0 } = clips[key];
      const buffer = buffers.get(src);
      if (!output || !isRunning() || !buffer) return () => {};
      const { context } = output;
      const start = context.currentTime + Math.max(0, later) + delay;
      const source = new AudioBufferSourceNode(context, { buffer, playbackRate: rate });
      const gain = new GainNode(context, { gain: volume });
      source.connect(gain).connect(output);
      source.start(start, from);
      if (length !== undefined) {
        gain.gain.setValueAtTime(volume, start + Math.max(0, length - FADE));
        gain.gain.linearRampToValueAtTime(0, start + length);
        source.stop(start + length);
      }
      const stop = (at: number) => {
        gain.gain.cancelScheduledValues(at);
        gain.gain.setTargetAtTime(0, at, 0.02);
        source.stop(at + 0.12);
      };
      playing.get(key)?.(start);
      playing.set(key, stop);
      source.onended = () => {
        if (playing.get(key) === stop) playing.delete(key);
      };
      return () => {
        if (playing.get(key) !== stop) return;
        playing.delete(key);
        stop(context.currentTime);
      };
    },
    /** 消音を切り替える。選択は、このタブを閉じるまで残る。 */
    toggle() {
      muted = !muted;
      writeMuted(mutedKey, muted);
      output?.gain.setTargetAtTime(muted ? 0 : 1, output.context.currentTime, 0.02);
      notify();
    },
  };
}

/** 消音の切り替え。まだ鳴らせないときは、操作を待っていることだけを示す。 */
export function SoundButton({ sound, className }: { sound: Pick<Sound, "useStatus" | "toggle">; className?: string }) {
  const status = sound.useStatus();
  // 押すと鳴り始めるので、ボタンにしない。ボタンにすると、同じ1回で消音にもなってしまう。
  if (status === "blocked") return <span role="status" className={className}>画面を押すと音が出ます</span>;
  return <button type="button" className={className} onClick={sound.toggle}>{status === "on" ? "音を止める" : "音を出す"}</button>;
}

function readMuted(key: string) {
  try {
    return window.sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeMuted(key: string, muted: boolean) {
  try {
    window.sessionStorage.setItem(key, muted ? "1" : "0");
  } catch {
    // 保存できない環境では、開いている間だけ覚えておく。
  }
}
