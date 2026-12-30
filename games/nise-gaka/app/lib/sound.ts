/** 大画面の合図の音。音源ファイルは使わず、その場で合成する。 */
type Note = { hz: number; at: number; length: number; to?: number; type?: OscillatorType; volume?: number };

const SOUNDS = {
  /** お絵描きの始まり。 */
  draw: [{ hz: 523, at: 0, length: 0.3 }, { hz: 659, at: 0.14, length: 0.3 }, { hz: 784, at: 0.28, length: 0.6 }],
  /** 全員が描き終わった合図。 */
  talk: [{ hz: 988, at: 0, length: 0.7 }, { hz: 784, at: 0.3, length: 1 }],
  vote: [{ hz: 880, at: 0, length: 0.8 }, { hz: 660, at: 0.3, length: 0.8 }, { hz: 880, at: 0.8, length: 1.1 }],
  guess: [{ hz: 330, at: 0, length: 0.25 }, { hz: 440, at: 0.18, length: 0.25 }, { hz: 587, at: 0.36, length: 0.6 }],
  /** 幕が開く。 */
  curtain: [{ hz: 180, to: 420, at: 0, length: 0.8, type: "sine" }],
  /** 1筆ずつの再生。 */
  brush: [{ hz: 620, to: 880, at: 0, length: 0.14, volume: 0.15 }],
  /** 小太鼓のように続けてから、ニセ画家の筆が光る。 */
  drum: Array.from({ length: 9 }, (_, i) => ({ hz: 120, to: 70, at: i * 0.1, length: 0.09, volume: 0.2 + i * 0.02 })),
  unveil: [
    { hz: 523, at: 0, length: 0.25 }, { hz: 659, at: 0.1, length: 0.25 }, { hz: 784, at: 0.2, length: 0.25 },
    { hz: 1047, at: 0.32, length: 1.1 }, { hz: 784, at: 0.32, length: 1.1 },
  ],
  tick: [{ hz: 1200, at: 0, length: 0.08 }],
} satisfies Record<string, Note[]>;

export type SoundName = keyof typeof SOUNDS;

export function playSound(audio: AudioContext, name: SoundName) {
  const notes: Note[] = SOUNDS[name];
  for (const { hz, at, length, to = hz, type = "triangle", volume = 0.32 } of notes) {
    const start = audio.currentTime + at;
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    tone.type = type;
    tone.frequency.setValueAtTime(hz, start);
    tone.frequency.exponentialRampToValueAtTime(to, start + length);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(0.03, length / 3));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    tone.connect(gain).connect(audio.destination);
    tone.start(start);
    tone.stop(start + length);
  }
}
