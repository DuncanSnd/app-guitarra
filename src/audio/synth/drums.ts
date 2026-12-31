/**
 * Bateria por modos de vibração: peles com frequências que não são múltiplas, esteira de ruído
 * filtrado e pratos com dezenas de ressonâncias. Módulo puro.
 */

import type { Hit } from '../../music/events';
import { addPartial, fade, filter, noise, normalize, saturate, type Random } from './dsp';

/** Modos de uma pele redonda, em relação ao mais grave. */
const SKIN = [1, 1.59, 2.14, 2.3, 2.65, 2.92, 3.6];

/** Ruído que some aos poucos. */
function burst(seconds: number, sampleRate: number, random: Random, decay: number): Float32Array {
  const samples = new Float32Array(Math.round(seconds * sampleRate));
  for (let i = 0; i < samples.length; i++) samples[i] = random() * Math.exp((-decay * i) / sampleRate);
  return samples;
}

/** Soma `source`, com o pico em `peak`. */
function add(target: Float32Array, source: Float32Array, peak: number): void {
  normalize(source, peak);
  for (let i = 0; i < Math.min(target.length, source.length); i++) target[i]! += source[i]!;
}

interface Skin {
  seconds: number;
  frequency: number;
  /** A pele fica tensa na batida: a altura começa acima e desce. */
  bend: number;
  bendRate: number;
  decay: number;
  /** Quanto maior, mais fracos os modos agudos. */
  slope: number;
}

function skin(sampleRate: number, { seconds, frequency, bend, bendRate, decay, slope }: Skin): Float32Array {
  const samples = new Float32Array(Math.round(seconds * sampleRate));
  SKIN.forEach((ratio, mode) => {
    const gain = 1 / (1 + slope * mode);
    const fall = decay * (1 + 0.55 * mode);
    for (let i = 0; i < samples.length; i++) {
      const t = i / sampleRate;
      const level = gain * Math.exp(-fall * t);
      if (level < 0.0005) break;
      const turns = frequency * ratio * (t + (bend / bendRate) * (1 - Math.exp(-bendRate * t)));
      samples[i]! += level * Math.sin(2 * Math.PI * turns);
    }
  });
  return normalize(samples, 1);
}

function kick(sampleRate: number, random: Random, variant: number): Float32Array {
  const samples = skin(sampleRate, { seconds: 0.45, frequency: 49 + variant, bend: 1.7, bendRate: 55, decay: 9, slope: 3 });
  add(samples, filter(burst(0.03, sampleRate, random, 260), sampleRate, 'faixa', 3200, 0.8), 0.75);
  addPartial(samples, sampleRate, 940, 0.22, 130);
  saturate(samples, 1.7);
  return filter(samples, sampleRate, 'pico', 320, 1, -5);
}

function snare(sampleRate: number, random: Random, variant: number): Float32Array {
  const samples = skin(sampleRate, { seconds: 0.4, frequency: 186 + 3 * variant, bend: 0.22, bendRate: 70, decay: 24, slope: 0.55 });
  normalize(samples, 0.75);

  // A esteira responde à pele: entra logo depois da batida e cai em dois tempos.
  const wires = new Float32Array(samples.length);
  for (let i = 0; i < wires.length; i++) {
    const t = i / sampleRate;
    wires[i] = random() * Math.min(1, t / 0.0015) * (0.75 * Math.exp(-34 * t) + 0.25 * Math.exp(-11 * t));
  }
  add(samples, filter(wires.slice(), sampleRate, 'faixa', 4200, 0.7), 0.55);
  add(samples, filter(wires, sampleRate, 'faixa', 1300, 0.7), 0.45);
  add(samples, filter(burst(0.012, sampleRate, random, 500), sampleRate, 'agudo', 2500), 0.45);
  saturate(samples, 1.5);
  filter(samples, sampleRate, 'agudo', 110);
  return filter(samples, sampleRate, 'grave', 8000);
}

function tom(sampleRate: number, random: Random, frequency: number): Float32Array {
  const samples = skin(sampleRate, { seconds: 0.8, frequency, bend: 0.35, bendRate: 28, decay: 6.5, slope: 1.3 });
  add(samples, filter(burst(0.02, sampleRate, random, 300), sampleRate, 'faixa', 2400, 0.7), 0.3);
  return saturate(samples, 1.4);
}

interface Metal {
  seconds: number;
  modes: number;
  lowest: number;
  highest: number;
  /** Queda dos modos graves e dos agudos (1/s). */
  decay: readonly [number, number];
  /** Quanto de ruído entra junto. */
  air: number;
}

/** Prato: muitas ressonâncias espalhadas. Poucas soariam como sino; só ruído, como chiado. */
function metal(sampleRate: number, random: Random, spec: Metal): Float32Array {
  const samples = new Float32Array(Math.round(spec.seconds * sampleRate));
  const chance = (): number => (random() + 1) / 2;
  const range = Math.log(spec.highest / spec.lowest);
  for (let mode = 0; mode < spec.modes; mode++) {
    const place = (mode + chance()) / spec.modes;
    const decay = (spec.decay[0] + (spec.decay[1] - spec.decay[0]) * place) * (0.7 + 0.6 * chance());
    const gain = 0.25 + 0.75 * chance() * chance();
    addPartial(samples, sampleRate, spec.lowest * Math.exp(range * place), gain, decay, Math.PI * random());
  }
  normalize(samples, 1);
  const air = burst(spec.seconds, sampleRate, random, spec.decay[1]);
  add(samples, filter(air, sampleRate, 'agudo', Math.max(5000, spec.lowest)), spec.air);
  add(samples, filter(burst(0.008, sampleRate, random, 700), sampleRate, 'agudo', 3000), 0.35);
  return samples;
}

function wood(sampleRate: number, random: Random, modes: readonly number[], decay: number): Float32Array {
  const samples = new Float32Array(Math.round(0.12 * sampleRate));
  modes.forEach((frequency, index) => {
    addPartial(samples, sampleRate, frequency, 1 / (1 + 0.45 * index), decay * (1 + 0.3 * index));
  });
  normalize(samples, 1);
  add(samples, burst(0.006, sampleRate, random, 900), 0.4);
  return samples;
}

function beep(sampleRate: number, frequency: number, decay: number): Float32Array {
  const samples = new Float32Array(Math.round(0.06 * sampleRate));
  addPartial(samples, sampleRate, frequency, 1, decay);
  return samples;
}

const CLOSED: Metal = { seconds: 0.14, modes: 60, lowest: 3000, highest: 14_000, decay: [55, 75], air: 0.5 };
const OPEN: Metal = { seconds: 0.7, modes: 70, lowest: 2600, highest: 14_000, decay: [6, 9], air: 0.4 };
const CRASH: Metal = { seconds: 2.4, modes: 130, lowest: 380, highest: 13_000, decay: [1.6, 4.5], air: 0.45 };

export function renderHit(hit: Hit, sampleRate: number, variant = 0): Float32Array {
  const random = noise(503 + 17 * variant);
  const finish = (samples: Float32Array, peak: number): Float32Array =>
    normalize(fade(samples, sampleRate, 0.0003, 0.012), peak);
  switch (hit) {
    case 'bumbo':
      return finish(kick(sampleRate, random, variant), 0.95);
    case 'caixa':
      return finish(snare(sampleRate, random, variant), 0.8);
    case 'tom':
      return finish(tom(sampleRate, random, 132), 0.8);
    case 'surdo':
      return finish(tom(sampleRate, random, 84), 0.85);
    case 'chimbal':
      return finish(metal(sampleRate, random, CLOSED), 0.34);
    case 'aberto':
      return finish(metal(sampleRate, random, OPEN), 0.34);
    case 'prato':
      return finish(metal(sampleRate, random, CRASH), 0.5);
    case 'aro':
      return finish(wood(sampleRate, random, [470, 1120, 1790, 2630, 3900], 70 + 5 * variant), 0.5);
    case 'baqueta':
      return finish(wood(sampleRate, random, [1450, 2380, 3700], 75), 0.7);
    case 'clique-forte':
      return finish(beep(sampleRate, 1760, 55), 0.8);
    case 'clique':
      return finish(beep(sampleRate, 1175, 55), 0.6);
    case 'clique-fraco':
      return finish(beep(sampleRate, 880, 75), 0.28);
  }
}
