import type { Leg } from "@/shared/types";

/** 太鼓と笛を、その場で合成して鳴らす。音のファイルは使わない。 */
export type Sound = ReturnType<typeof createSound>;
export type Hit = { at: number; kind: "tap" | "taiko" | "whistle" | "trill" };

export function createSound() {
  const context = new AudioContext();
  void context.resume();
  const master = new DynamicsCompressorNode(context, { threshold: -14, ratio: 6 });
  master.connect(context.destination);

  /** 音の高さが下がる太鼓の胴と、短い革の音。 */
  function drum(at: number, power: number) {
    const body = new OscillatorNode(context, { frequency: 160 });
    const gain = new GainNode(context, { gain: 0 });
    body.frequency.setValueAtTime(170, at);
    body.frequency.exponentialRampToValueAtTime(58, at + 0.16);
    gain.gain.setValueAtTime(power, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.5);
    body.connect(gain).connect(master);
    body.start(at);
    body.stop(at + 0.5);

    const skin = new OscillatorNode(context, { type: "triangle", frequency: 420 });
    const snap = new GainNode(context, { gain: 0 });
    snap.gain.setValueAtTime(power * 0.5, at);
    snap.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
    skin.connect(snap).connect(master);
    skin.start(at);
    skin.stop(at + 0.06);
  }

  /** 高い音を細かく揺らした笛。 */
  function whistle(at: number, seconds: number) {
    const tone = new OscillatorNode(context, { type: "square", frequency: 2350 });
    const wobble = new OscillatorNode(context, { frequency: 32 });
    const depth = new GainNode(context, { gain: 130 });
    const filter = new BiquadFilterNode(context, { type: "bandpass", frequency: 2400, Q: 4 });
    const gain = new GainNode(context, { gain: 0 });
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.22, at + 0.02);
    gain.gain.setValueAtTime(0.22, at + seconds - 0.05);
    gain.gain.linearRampToValueAtTime(0, at + seconds);
    wobble.connect(depth).connect(tone.frequency);
    tone.connect(filter).connect(gain).connect(master);
    for (const node of [tone, wobble]) {
      node.start(at);
      node.stop(at + seconds);
    }
  }

  function note(at: number, frequency: number, seconds: number) {
    const tone = new OscillatorNode(context, { type: "sawtooth", frequency });
    const filter = new BiquadFilterNode(context, { type: "lowpass", frequency: 1800 });
    const gain = new GainNode(context, { gain: 0 });
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.16, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, at + seconds);
    tone.connect(filter).connect(gain).connect(master);
    tone.start(at);
    tone.stop(at + seconds);
  }

  return {
    /** @param delay いまから何秒後か */
    hit(kind: Hit["kind"], delay = 0) {
      const at = context.currentTime + Math.max(0, delay);
      if (kind === "tap") drum(at, 0.35);
      if (kind === "taiko") drum(at, 1);
      if (kind === "whistle") whistle(at, 0.7);
      if (kind === "trill") for (const i of [0, 1, 2]) whistle(at + i * 0.18, 0.13);
    },
    /** 1本取ったときと、優勝したときの短い節。 */
    fanfare(long: boolean) {
      const start = context.currentTime + 0.4;
      const notes = long ? [392, 523, 659, 784, 659, 784, 1047] : [523, 659, 784, 1047];
      notes.forEach((frequency, i) => note(start + i * 0.15, frequency, i === notes.length - 1 ? 1 : 0.24));
    },
    close: () => void context.close(),
  };
}

/** 1本の間に鳴らす音の予定。 */
export function hitsOf({ beats, braces, duration }: Leg): Hit[] {
  return [
    ...[-3000, -2000, -1000].map((at) => ({ at, kind: "taiko" as const })),
    { at: 0, kind: "whistle" },
    // 「オー」で軽く、「エス！」で強く。
    ...beats.flatMap((at) => [{ at: at - 600, kind: "tap" as const }, { at, kind: "taiko" as const }]),
    ...braces.map((at) => ({ at, kind: "trill" as const })),
    { at: duration, kind: "whistle" },
  ];
}
