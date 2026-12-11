// 一块扣上去的那一声：一小段带通的噪声（塑料碰塑料的"咔"）加一个很短的低音（扣实的"嗒"）。

let audio: AudioContext | null = null, last = 0;

/**
 * 响一声。studs：这块有几颗凸点，越大的块声音越低。
 * 浏览器要等人点过页面才让出声，在那之前调用不响，也不报错。
 */
export function clack(studs = 2): void {
  const Audio = globalThis.AudioContext;
  if (!Audio || globalThis.navigator?.userActivation?.hasBeenActive === false) return;
  audio ??= new Audio();
  if (audio.state === 'suspended') void audio.resume();
  const t = audio.currentTime;
  if (t - last < 0.03) return; // 几块同时落定只响一声，不然糊成一片
  last = t;
  const pitch = 1 / (1 + Math.log2(Math.max(1, studs)) * 0.14);

  const n = Math.floor(audio.sampleRate * 0.03), noise = audio.createBuffer(1, n, audio.sampleRate), data = noise.getChannelData(0);
  for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (n * 0.12));
  const source = audio.createBufferSource(), band = audio.createBiquadFilter(), snap = audio.createGain();
  source.buffer = noise;
  band.type = 'bandpass';
  band.frequency.value = 2600 * pitch;
  band.Q.value = 2.4;
  snap.gain.value = 0.22;
  source.connect(band).connect(snap).connect(audio.destination);
  source.start(t);

  const tone = audio.createOscillator(), thud = audio.createGain();
  tone.frequency.setValueAtTime(520 * pitch, t);
  tone.frequency.exponentialRampToValueAtTime(240 * pitch, t + 0.04);
  thud.gain.setValueAtTime(0.1, t);
  thud.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
  tone.connect(thud).connect(audio.destination);
  tone.start(t);
  tone.stop(t + 0.06);
}
