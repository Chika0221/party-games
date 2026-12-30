/** 大画面だけで鳴らす効果音。素材は使わず、その場で合成する。 */
let audio: AudioContext | null = null;

/** ブラウザは、画面を一度操作するまで音を止めている。ボタンから呼ぶ。 */
export function enableSound() {
  audio ??= new AudioContext();
  void audio.resume();
}

function tone(frequency: number, delay: number, length: number, type: OscillatorType = "triangle") {
  if (!audio) return;
  const start = audio.currentTime + delay;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = type;
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.18, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + length);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start(start);
  oscillator.stop(start + length);
}

/** 紙をめくる音。 */
function rustle() {
  if (!audio) return;
  const length = 0.28;
  const buffer = audio.createBuffer(1, audio.sampleRate * length, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / data.length) * 0.35;
  const source = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  filter.type = "highpass";
  filter.frequency.value = 1800;
  source.buffer = buffer;
  source.connect(filter).connect(audio.destination);
  source.start();
}

export function play(name: "word" | "lie" | "real") {
  if (audio?.state !== "running") return;
  rustle();
  if (name === "lie") {
    tone(196, 0.3, 0.3);
    tone(147, 0.5, 0.5);
  }
  if (name === "real") [523, 659, 784, 1047].forEach((frequency, i) => tone(frequency, 0.3 + i * 0.12, 1.2));
  if (name === "word") tone(440, 0.3, 0.9, "sine");
}
