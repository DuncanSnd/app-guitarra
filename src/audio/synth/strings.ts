/**
 * Cordas por modelo físico (Karplus-Strong estendido): um pulso circula em um atraso do tamanho
 * da corda e perde primeiro os agudos, como na corda de verdade. Módulo puro.
 */

import { fade, filter, noise, normalize, saturate, type Random } from './dsp';

interface StringSpec {
  /** Segundos até o som cair 60 dB: no fundamental de 110 Hz e em 3 kHz. */
  sustain: number;
  bright: number;
  /** Onde a corda é tocada, em fração do comprimento. */
  position: number;
  /** Dureza do ataque: acima desta frequência, a palhetada perde força. */
  hardness: number;
  /** Quanto do ataque é raspado, e não puxado. */
  scrape: number;
}

/** Perda do filtro da corda, `(1 - p) / (1 - p/z)`, em uma frequência. */
const loopGain = (p: number, w: number): number => (1 - p) / Math.sqrt(1 - 2 * p * Math.cos(w) + p * p);

function solveDamping(ratio: number, w: number): number {
  let low = 0;
  let high = 0.95;
  for (let i = 0; i < 24; i++) {
    const middle = (low + high) / 2;
    if (loopGain(middle, w) > ratio) low = middle;
    else high = middle;
  }
  return low;
}

function vibrate(
  target: Float32Array,
  sampleRate: number,
  frequency: number,
  spec: StringSpec,
  level: number,
  random: Random,
  startAt = 0,
): void {
  const w = (2 * Math.PI * frequency) / sampleRate;
  const wBright = (2 * Math.PI * 3000) / sampleRate;
  const sustain = spec.sustain * Math.sqrt(110 / frequency);
  const perLoop = 10 ** (-3 / (frequency * sustain));
  const p = solveDamping(10 ** (-3 / (frequency * Math.min(spec.bright, sustain))) / perLoop, wBright);
  const loss = Math.min(0.99995, perLoop / loopGain(p, w));

  // O atraso total precisa ser um período exato: parte inteira e um filtro para a fração.
  const period = sampleRate / frequency - Math.atan2(p * Math.sin(w), 1 - p * Math.cos(w)) / w;
  const size = Math.floor(period - 0.3);
  const fraction = period - size;
  const c = Math.sin(((1 - fraction) * w) / 2) / Math.sin(((1 + fraction) * w) / 2);

  const burst = Math.round(sampleRate / frequency);
  const comb = Math.max(1, Math.round(burst * spec.position));
  const pulse = new Float32Array(burst * 2);
  const shaped = new Float32Array(burst * 2);
  const soft = 1 - Math.exp((-2 * Math.PI * spec.hardness) / sampleRate);
  const softer = 1 - Math.exp((-2 * Math.PI * spec.hardness * 3) / sampleRate);
  let first = 0;
  let second = 0;
  for (let i = 0; i < pulse.length; i++) {
    const pull = i === 0 ? 1 / soft : 0;
    const scrape = i < burst ? spec.scrape * random() * (1 - i / burst) : 0;
    first += soft * (pull + scrape - first);
    second += softer * (first - second);
    shaped[i] = second;
    pulse[i] = second - (i >= comb ? shaped[i - comb]! : 0);
  }

  const line = new Float32Array(size);
  let index = 0;
  let low = 0;
  let before = 0;
  let after = 0;
  for (let i = 0; startAt + i < target.length; i++) {
    low = (1 - p) * line[index]! + p * low;
    after = c * low + before - c * after; // passa-tudo: só atrasa
    before = low;
    const value = (i < pulse.length ? pulse[i]! : 0) + loss * after;
    line[index] = value;
    index = index + 1 === size ? 0 : index + 1;
    target[startAt + i]! += level * value;
  }
}

/** A corda vibra em dois planos: um some logo, o outro sustenta. É o que dá vida à nota. */
function pluck(seconds: number, sampleRate: number, frequency: number, spec: StringSpec, random: Random): Float32Array {
  const samples = new Float32Array(Math.round(seconds * sampleRate));
  vibrate(samples, sampleRate, frequency * 1.0003, { ...spec, sustain: spec.sustain * 0.4 }, 0.5, random);
  vibrate(samples, sampleRate, frequency * 0.9998, spec, 0.5, random);
  return normalize(samples, 1);
}

/** O captador ouve um ponto só da corda. */
function pickup(samples: Float32Array, sampleRate: number, frequency: number, position: number): void {
  const delay = Math.max(1, Math.round((sampleRate / frequency) * position));
  for (let i = samples.length - 1; i >= delay; i--) samples[i]! -= 0.8 * samples[i - delay]!;
  normalize(samples, 1);
}

const finish = (samples: Float32Array, sampleRate: number): Float32Array =>
  normalize(fade(samples, sampleRate, 0.001, 0.05), 0.8);

export function cleanGuitar(frequency: number, sampleRate: number, variant: number, muted: boolean): Float32Array {
  const spec: StringSpec = muted
    ? { sustain: 0.35, bright: 0.12, position: 0.09, hardness: 1300, scrape: 0.5 }
    : { sustain: 7, bright: 1.3, position: 0.13 + 0.02 * variant, hardness: 1500, scrape: 0.35 };
  const samples = pluck(muted ? 0.5 : 4, sampleRate, frequency, spec, noise(101 + variant));
  pickup(samples, sampleRate, frequency, 0.21);
  saturate(samples, 1.3, 0.12);
  // Alto-falante de guitarra: quase nada acima de 5 kHz.
  filter(samples, sampleRate, 'agudo', 90);
  filter(samples, sampleRate, 'pico', 450, 0.8, -3);
  filter(samples, sampleRate, 'pico', 2600, 1, 4);
  filter(samples, sampleRate, 'grave', 5000);
  return finish(samples, sampleRate);
}

/**
 * Power chord (fundamental, quinta e oitava) com distorção. As cordas são somadas **antes** de
 * distorcer: é isso que dá o peso, e não funciona nota por nota.
 */
export function drivenGuitar(frequency: number, sampleRate: number, variant: number, muted: boolean): Float32Array {
  const random = noise(211 + variant);
  const rate = sampleRate * 2; // a distorção cria agudos que dobrariam para dentro do som
  const samples = new Float32Array(Math.round((muted ? 0.45 : 3.2) * sampleRate) * 2);
  const spec: StringSpec = muted
    ? { sustain: 0.5, bright: 0.1, position: 0.07, hardness: 1600, scrape: 0.6 }
    : { sustain: 9, bright: 1.6, position: 0.08 + 0.015 * variant, hardness: 2200, scrape: 0.5 };
  // Quinta pura (7,02 semitons): temperada, a distorção transformaria a diferença em batimento.
  const detune = 0.02 * random(); // o acorde inteiro: as duas guitarras não ficam idênticas
  [0, 7.02, 12].forEach((interval, string) => {
    const tuned = frequency * 2 ** ((interval + detune) / 12);
    vibrate(samples, rate, tuned, spec, string === 0 ? 1 : 0.8, random, Math.round(string * 0.004 * rate));
  });
  filter(samples, rate, 'agudo', muted ? 80 : 100);
  filter(samples, rate, 'pico', 900, 0.7, 4);
  normalize(samples, 1);
  saturate(samples, 9, 0.2);
  filter(samples, rate, 'agudo', 70);
  filter(samples, rate, 'grave', 6500);
  saturate(samples, 1.8);
  // Caixa com alto-falante de 12 polegadas.
  filter(samples, rate, 'agudo', 80);
  filter(samples, rate, 'pico', 115, 1.1, muted ? 5 : 2);
  filter(samples, rate, 'pico', 420, 1, -2.5);
  filter(samples, rate, 'pico', 2500, 1.2, 5);
  filter(samples, rate, 'grave', 4300, 0.8);
  filter(samples, rate, 'grave', 4800);
  return finish(
    samples.filter((_, index) => index % 2 === 0),
    sampleRate,
  );
}

/** Ressonâncias do ar e do tampo do violão. */
const BODY = [
  { mode: 102, q: 9, gain: 1 },
  { mode: 196, q: 11, gain: 1.1 },
  { mode: 285, q: 12, gain: 0.7 },
  { mode: 415, q: 12, gain: 0.7 },
  { mode: 640, q: 9, gain: 0.6 },
  { mode: 1150, q: 5, gain: 0.5 },
];

export function nylonGuitar(frequency: number, sampleRate: number, variant: number): Float32Array {
  const random = noise(307 + variant);
  const spec: StringSpec = {
    sustain: 3.2,
    bright: 0.35,
    position: 0.24 + 0.03 * variant,
    hardness: 900,
    scrape: 0.25,
  };
  const samples = pluck(3, sampleRate, frequency, spec, random);
  // O dedo também bate no tampo.
  for (let i = 0; i < 0.03 * sampleRate; i++) samples[i]! += 0.35 * random() * Math.exp((-160 * i) / sampleRate);
  const dry = samples.slice();
  for (const { mode, q, gain } of BODY) {
    const ring = filter(dry.slice(), sampleRate, 'faixa', mode, q);
    for (let i = 0; i < samples.length; i++) samples[i]! += gain * ring[i]!;
  }
  filter(samples, sampleRate, 'agudo', 75);
  filter(samples, sampleRate, 'grave', 6000);
  return finish(samples, sampleRate);
}

export function bassGuitar(frequency: number, sampleRate: number, variant: number): Float32Array {
  const spec: StringSpec = {
    sustain: 5,
    bright: 0.45,
    position: 0.17 + 0.02 * variant,
    hardness: 750,
    scrape: 0.3,
  };
  const samples = pluck(2.6, sampleRate, frequency, spec, noise(401 + variant));
  pickup(samples, sampleRate, frequency, 0.12);
  saturate(samples, 1.8, 0.15);
  filter(samples, sampleRate, 'agudo', 32);
  filter(samples, sampleRate, 'pico', 90, 0.9, 4);
  filter(samples, sampleRate, 'pico', 700, 1, 2);
  filter(samples, sampleRate, 'grave', 3200);
  return finish(samples, sampleRate);
}
