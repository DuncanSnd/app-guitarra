/** Afinador: afinações, escolha da corda, suavização da leitura e cores. Módulo puro. */

import { median } from './level';
import { centsFromMidi, midiToFrequency, STANDARD_TUNING } from './note';
import type { Pitch } from './pitch';

/** Distância em que a corda já soa afinada. */
export const IN_TUNE_CENTS = 4;
/** Além disso, a nota está mais perto de outra corda, ou não é corda solta. */
const REACH_CENTS = 300;
/** Com a corda escolhida à mão. Mais que isso é outra corda, e mandar apertar poderia arrebentá-la. */
const LOCKED_REACH_CENTS = 350;
const KEEP = 7;
const NEEDED = 4;
const MIN_CLARITY = 0.9;
/** Salto que indica outra corda, e não a mesma sendo afinada. */
const JUMP_CENTS = 80;

/** Frequência do Lá de referência (A4), em Hz. */
export const REFERENCE = { min: 420, max: 450, standard: 440 } as const;
export const clampReference = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.round(Math.min(REFERENCE.max, Math.max(REFERENCE.min, value)))
    : REFERENCE.standard;

/** Os cálculos de nota do app supõem 440 Hz; outra referência desloca todas as notas por igual. */
const shiftOf = (reference: number): number => 1200 * Math.log2(reference / REFERENCE.standard);
export const targetFrequency = (midi: number, reference: number): number =>
  (midiToFrequency(midi) * reference) / REFERENCE.standard;

export interface Tuning {
  id: string;
  name: string;
  /** Da 6ª para a 1ª corda. Vazia = cromática: vale a nota mais próxima. */
  strings: readonly number[];
  flats: boolean;
  /** Alguma corda fica mais esticada que na afinação padrão. */
  tighter: boolean;
}

/** Cada afinação é a padrão com um ajuste por corda, em semitons, da 6ª para a 1ª. */
function tuning(id: string, name: string, changes: readonly number[], flats = false): Tuning {
  return {
    id,
    name,
    strings: STANDARD_TUNING.map((midi, string) => midi + changes[string]!),
    flats,
    tighter: changes.some((change) => change > 0),
  };
}

export const TUNINGS: readonly Tuning[] = [
  tuning('padrao', 'Padrão', [0, 0, 0, 0, 0, 0]),
  tuning('meio-tom', 'Meio tom abaixo', [-1, -1, -1, -1, -1, -1], true),
  tuning('um-tom', 'Um tom abaixo', [-2, -2, -2, -2, -2, -2]),
  tuning('drop-d', 'Drop D', [-2, 0, 0, 0, 0, 0]),
  tuning('open-g', 'Open G', [-2, -2, 0, 0, 0, -2]),
  tuning('open-d', 'Open D', [-2, 0, 0, -1, -2, -2]),
  tuning('open-e', 'Open E', [0, 2, 2, 1, 0, 0]),
  tuning('open-a', 'Open A', [0, 0, 2, 2, 2, 0]),
  tuning('dadgad', 'DADGAD', [-2, 0, 0, 0, -2, -2]),
  { id: 'cromatica', name: 'Cromática', strings: [], flats: false, tighter: false },
];
export const findTuning = (id: unknown): Tuning => TUNINGS.find((item) => item.id === id) ?? TUNINGS[0]!;

export interface TunerSettings {
  tuning: Tuning;
  reference: number;
  /** Corda escolhida à mão (0 = 6ª); `null` = a mais próxima. */
  locked: number | null;
}

export interface TunerReading {
  /** Nota a alcançar; `null` quando o som não está perto de nenhuma. */
  midi: number | null;
  /** 0 = 6ª corda; `null` sem nota a alcançar ou na afinação cromática. */
  string: number | null;
  cents: number;
  frequency: number;
}

/** Compara a frequência com a corda escolhida, a corda mais próxima ou a nota mais próxima. */
export function readTuning(frequency: number, { tuning, reference, locked }: TunerSettings): TunerReading {
  const from = (midi: number): number => centsFromMidi(frequency, midi) - shiftOf(reference);
  if (tuning.strings.length === 0) {
    const midi = Math.round(from(0) / 100);
    return { midi, string: null, cents: from(midi), frequency };
  }
  const candidates = tuning.strings
    .map((midi, string) => ({ midi, string, cents: from(midi) }))
    .filter(({ string }) => locked === null || string === locked);
  const best = candidates.reduce((a, b) => (Math.abs(b.cents) < Math.abs(a.cents) ? b : a));
  const reach = locked === null ? REACH_CENTS : LOCKED_REACH_CENTS;
  return Math.abs(best.cents) <= reach ? { ...best, frequency } : { midi: null, string: null, cents: 0, frequency };
}

/** Devolve só a frequência que várias leituras seguidas confirmam; na dúvida, nada. */
export class Tuner {
  private recent: number[] = [];

  reset(): void {
    this.recent = [];
  }

  push(pitch: Pitch | null): number | null {
    if (!pitch || pitch.clarity < MIN_CLARITY) {
      this.reset();
      return null;
    }
    const last = this.recent.at(-1);
    if (last && Math.abs(1200 * Math.log2(pitch.frequency / last)) > JUMP_CENTS) this.reset();
    this.recent = [...this.recent, pitch.frequency].slice(-KEEP);
    return this.recent.length < NEEDED ? null : median(this.recent);
  }
}

export type TunerAdvice = 'afinada' | 'apertar' | 'afrouxar';
export const adviceFor = (cents: number): TunerAdvice =>
  Math.abs(cents) <= IN_TUNE_CENTS ? 'afinada' : cents < 0 ? 'apertar' : 'afrouxar';

type Rgb = readonly [number, number, number];
/** Distância em cents, cor do fundo (escura, para o texto branco) e cor do centro da escala. */
const SHADES: readonly (readonly [number, Rgb, Rgb])[] = [
  [IN_TUNE_CENTS, [12, 88, 44], [99, 214, 143]],
  [14, [104, 92, 0], [255, 224, 102]],
  [28, [142, 66, 0], [255, 167, 77]],
  [50, [134, 20, 20], [255, 129, 114]],
];
const mix = (a: Rgb, b: Rgb, amount: number): string =>
  `rgb(${a.map((value, i) => Math.round(value + (b[i]! - value) * amount)).join(' ')})`;

/** Verde na nota, passando por amarelo e laranja até o vermelho, a meio semitom ou mais. */
export function shadeFor(cents: number): { ground: string; accent: string } {
  const distance = Math.abs(cents);
  const next = SHADES.findIndex(([limit]) => distance <= limit);
  const b = SHADES.at(next)!;
  const a = next <= 0 ? b : SHADES[next - 1]!;
  const amount = a === b ? 0 : (distance - a[0]) / (b[0] - a[0]);
  return { ground: mix(a[1], b[1], amount), accent: mix(a[2], b[2], amount) };
}
