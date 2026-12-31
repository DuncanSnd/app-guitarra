/**
 * Timbres sintetizados, sem samples. Módulo puro: devolve amostras prontas para tocar.
 *
 * As notas somam parciais, cada um com o seu decaimento. Um oscilador recursivo evita
 * calcular um seno por amostra, para o celular preparar tudo sem demora.
 */

import type { Hit, Sound, TimbreId } from '../music/events';
import { midiToFrequency } from './note';

interface Partial {
  ratio: number;
  gain: number;
  /** Quanto maior, mais rápido some (1/s). */
  decay: number;
}

interface Timbre {
  name: string;
  seconds: number;
  attack: number;
  partials: readonly Partial[];
}

const harmonics = (count: number, make: (n: number) => Omit<Partial, 'ratio'> & { ratio?: number }): Partial[] =>
  Array.from({ length: count }, (_, index) => ({ ratio: index + 1, ...make(index + 1) }));

/** Corda dedilhada em uma fração do comprimento: alguns harmônicos somem, como na guitarra. */
const plucked = (count: number, position: number, slope: number, decay: number, damping: number): Partial[] =>
  harmonics(count, (n) => ({
    gain: Math.abs(Math.sin(Math.PI * n * position)) / n ** slope,
    decay: decay + damping * n,
  }));

export const TIMBRES: Record<TimbreId, Timbre> = {
  baixo: { name: 'Baixo', seconds: 2.5, attack: 0.006, partials: plucked(9, 0.23, 1.25, 0.7, 0.55) },
  piano: {
    name: 'Piano',
    seconds: 4,
    attack: 0.003,
    partials: harmonics(12, (n) => ({
      ratio: n * Math.sqrt(1 + 0.0004 * n * n),
      gain: 1 / n ** 1.35,
      decay: 0.8 + 0.45 * n,
    })),
  },
  eletrico: {
    name: 'Piano elétrico',
    seconds: 4,
    attack: 0.004,
    partials: [
      { ratio: 1, gain: 1, decay: 0.9 },
      { ratio: 2, gain: 0.22, decay: 1.6 },
      { ratio: 3, gain: 0.1, decay: 2.4 },
      { ratio: 4, gain: 0.05, decay: 3.5 },
      { ratio: 14, gain: 0.07, decay: 18 },
    ],
  },
  guitarra: { name: 'Guitarra limpa', seconds: 4, attack: 0.002, partials: plucked(14, 0.16, 1.05, 0.7, 0.35) },
  violao: { name: 'Violão de náilon', seconds: 3, attack: 0.004, partials: plucked(9, 0.31, 1.5, 1.3, 0.7) },
  orgao: {
    name: 'Órgão',
    seconds: 4,
    attack: 0.015,
    partials: [
      { ratio: 1, gain: 1, decay: 0 },
      { ratio: 2, gain: 0.6, decay: 0 },
      { ratio: 3, gain: 0.35, decay: 0 },
      { ratio: 4, gain: 0.2, decay: 0 },
      { ratio: 8, gain: 0.05, decay: 0 },
    ],
  },
};

export const HARMONY_TIMBRES: readonly TimbreId[] = ['guitarra', 'piano', 'eletrico', 'violao', 'orgao'];

function normalize(samples: Float32Array, peak: number): Float32Array {
  let highest = 0;
  for (const value of samples) highest = Math.max(highest, Math.abs(value));
  if (highest > 0) for (let i = 0; i < samples.length; i++) samples[i]! *= peak / highest;
  return samples;
}

export function renderNote(id: TimbreId, midi: number, sampleRate: number): Float32Array {
  const { seconds, attack, partials } = TIMBRES[id];
  const samples = new Float32Array(Math.round(seconds * sampleRate));
  const fundamental = midiToFrequency(midi);

  for (const { ratio, gain, decay } of partials) {
    const frequency = fundamental * ratio;
    if (frequency > Math.min(sampleRate * 0.45, 12_000)) continue;
    const step = (2 * Math.PI * frequency) / sampleRate;
    const loss = Math.exp(-decay / sampleRate);
    const a = 2 * loss * Math.cos(step);
    const b = loss * loss;
    let previous = 0;
    let current = loss * Math.sin(step);
    for (let i = 1; i < samples.length; i++) {
      samples[i]! += gain * current;
      const next = a * current - b * previous;
      previous = current;
      current = next;
    }
  }

  const rise = attack * sampleRate;
  const fall = 0.03 * sampleRate;
  for (let i = 0; i < samples.length; i++) {
    samples[i]! *= Math.min(1, i / rise, (samples.length - 1 - i) / fall);
  }
  return normalize(samples, 0.8);
}

/** Ruído repetível, para o mesmo som sair igual em todo aparelho. */
function noise(): () => number {
  let seed = 20_011;
  return () => {
    seed = (seed * 16_807) % 2_147_483_647;
    return (seed / 2_147_483_647) * 2 - 1;
  };
}

function build(seconds: number, sampleRate: number, peak: number, at: (t: number) => number): Float32Array {
  const samples = new Float32Array(Math.round(seconds * sampleRate));
  const fall = 0.004 * sampleRate;
  for (let i = 0; i < samples.length; i++) {
    samples[i] = at(i / sampleRate) * Math.min(1, (samples.length - 1 - i) / fall);
  }
  return normalize(samples, peak);
}

const sine = (frequency: number, t: number): number => Math.sin(2 * Math.PI * frequency * t);

/** Ruído só com os agudos: `order` diferenças seguidas. */
function brightNoise(order: number): () => number {
  const next = noise();
  const memory = new Array<number>(order).fill(0);
  return () => {
    let value = next();
    for (let i = 0; i < order; i++) {
      const before = memory[i]!;
      memory[i] = value;
      value -= before;
    }
    return value;
  };
}

export function renderHit(hit: Hit, sampleRate: number): Float32Array {
  switch (hit) {
    case 'bumbo': // a altura cai de 160 para 50 Hz
      return build(0.4, sampleRate, 0.95, (t) => {
        const phase = 50 * t + (110 / 32) * (1 - Math.exp(-32 * t));
        return Math.sin(2 * Math.PI * phase) * Math.exp(-8 * t) * Math.min(1, t / 0.001);
      });
    case 'caixa': {
      const hiss = brightNoise(1);
      return build(0.25, sampleRate, 0.75, (t) => 0.7 * hiss() * Math.exp(-20 * t) + 0.8 * sine(185, t) * Math.exp(-26 * t));
    }
    case 'chimbal': {
      const hiss = brightNoise(2);
      return build(0.09, sampleRate, 0.32, (t) => hiss() * Math.exp(-55 * t));
    }
    case 'aberto': {
      const hiss = brightNoise(2);
      return build(0.4, sampleRate, 0.32, (t) => hiss() * Math.exp(-9 * t));
    }
    case 'prato': {
      const hiss = brightNoise(2);
      return build(1.8, sampleRate, 0.4, (t) => hiss() * Math.exp(-2.8 * t));
    }
    case 'aro':
      return build(0.06, sampleRate, 0.5, (t) => (sine(1650, t) + 0.6 * sine(2480, t)) * Math.exp(-85 * t));
    case 'baqueta':
      return build(0.07, sampleRate, 0.7, (t) => (sine(2300, t) + 0.5 * sine(3700, t)) * Math.exp(-70 * t));
    case 'clique-forte':
      return build(0.06, sampleRate, 0.8, (t) => sine(1760, t) * Math.exp(-55 * t));
    case 'clique':
      return build(0.06, sampleRate, 0.6, (t) => sine(1175, t) * Math.exp(-55 * t));
    case 'clique-fraco':
      return build(0.045, sampleRate, 0.28, (t) => sine(880, t) * Math.exp(-75 * t));
  }
}

export const soundKey = (sound: Sound): string =>
  typeof sound === 'string' ? sound : `${sound.timbre}-${sound.midi}`;

export const renderSound = (sound: Sound, sampleRate: number): Float32Array =>
  typeof sound === 'string' ? renderHit(sound, sampleRate) : renderNote(sound.timbre, sound.midi, sampleRate);

/** Equilíbrio entre os canais com todos os volumes iguais. */
export const CHANNEL_GAINS = { bateria: 0.64, baixo: 0.5, harmonia: 0.25, metronomo: 0.7, contagem: 0.5 } as const;

/** Volume da tela (0 a 100) em ganho. A curva quadrada acompanha melhor o ouvido. */
export const volumeToGain = (volume: number): number => (volume / 100) ** 2;
