/** 大画面の合図の音。音源ファイルは使わず、その場で合成する。 */
type Note = { hz: number; at: number; length: number; to?: number; type?: OscillatorType };

const SOUNDS = {
  /** 投票が始まる合図。会話に負けない、鐘のような音。 */
  vote: [{ hz: 880, at: 0, length: 0.9 }, { hz: 660, at: 0.35, length: 0.9 }, { hz: 880, at: 0.9, length: 1.2 }],
  guess: [{ hz: 330, at: 0, length: 0.25 }, { hz: 440, at: 0.18, length: 0.25 }, { hz: 587, at: 0.36, length: 0.6 }],
  /** 遠ぼえ。 */
  result: [{ hz: 260, to: 520, at: 0, length: 0.7 }, { hz: 520, to: 390, at: 0.65, length: 1.3 }],
  tick: [{ hz: 1200, at: 0, length: 0.08 }],
} satisfies Record<string, Note[]>;

export type SoundName = keyof typeof SOUNDS;

export function playSound(audio: AudioContext, name: SoundName) {
  const notes: Note[] = SOUNDS[name];
  for (const { hz, at, length, to = hz, type = "triangle" } of notes) {
    const start = audio.currentTime + at;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.type = type;
    tone.frequency.setValueAtTime(hz, start);
    tone.frequency.exponentialRampToValueAtTime(to, start + length);
    volume.gain.setValueAtTime(0.0001, start);
    volume.gain.exponentialRampToValueAtTime(0.35, start + 0.03);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + length);
    tone.connect(volume).connect(audio.destination);
    tone.start(start);
    tone.stop(start + length);
  }
}
