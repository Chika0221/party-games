/**
 * 早押しクイズ用の音を計算だけで作る。録音も既存の素材も使わない。
 * 使い方: node scripts/make-buzzer-sounds.mjs <出力先フォルダ>
 * red / green / white / blue は各席の早押し音、but は不正解音。
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const RATE = 44100;
/** 席の色 → 和音（MIDI の音番号）。 */
const CHORDS = { red: [55, 59, 62], green: [62, 66, 69], white: [76, 79, 84], blue: [83, 86, 91] };
/** 倍音: [倍率, 大きさ, 減衰の速さ] */
const PARTIALS = [[1, 1, 1], [2, 0.25, 1.4], [3, 0.12, 1.8], [5, 0.06, 2.5]];
/** 減衰が始まるまでの秒数。 */
const HOLD = 0.45;
const DECAY = 3.2;

const midi = (n) => 440 * 2 ** ((n - 69) / 12);

/** 波形を作り、音量をそろえて、終わりを滑らかに消す。 */
function render(seconds, fn) {
  const x = Float64Array.from({ length: Math.round(seconds * RATE) }, (_, i) => fn(i / RATE));
  const peak = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const fade = 0.05 * RATE;
  return x.map((v, i) => (v / peak) * 0.8 * Math.min(1, (x.length - 1 - i) / fade));
}

const chime = (notes) => render(2.6, (t) => {
  let v = 0;
  for (const n of notes) for (const [ratio, gain, speed] of PARTIALS) {
    const f = midi(n) * ratio;
    if (f < 16000) v += gain * Math.sin(2 * Math.PI * f * t) * Math.exp(-Math.max(0, t - HOLD) * DECAY * speed);
  }
  return v * Math.min(1, t / 0.004);
});

/** 少しずらした2つの低い音を重ねて、うなりのあるブザーにする。 */
const buzz = (seconds) => render(seconds + 0.06, (t) => {
  const env = Math.min(1, t / 0.006, (seconds - t) / 0.03);
  if (env <= 0) return 0;
  let v = 0;
  for (const f of [110, 113.5]) for (let k = 1; k <= 24; k++) v += Math.sin(2 * Math.PI * f * k * t) / k / (1 + (k / 12) ** 2);
  return env * v;
});

/** 16bit モノラルの WAV にする。 */
function wav(x) {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write("RIFF"); b.writeUInt32LE(36 + x.length * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => b.writeInt16LE(Math.round(v * 32767), 44 + i * 2));
  return b;
}

const out = process.argv[2];
if (!out) {
  console.error("使い方: node scripts/make-buzzer-sounds.mjs <出力先フォルダ>");
  process.exit(1);
}
mkdirSync(out, { recursive: true });
for (const [name, notes] of Object.entries(CHORDS)) writeFileSync(join(out, `${name}.wav`), wav(chime(notes)));
writeFileSync(join(out, "but.wav"), wav(buzz(0.7)));
