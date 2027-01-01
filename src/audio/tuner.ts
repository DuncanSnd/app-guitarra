/** Afinador: escolhe a corda e suaviza a leitura. Módulo puro. */

import { median } from './level';
import { centsFromMidi, STANDARD_TUNING } from './note';
import type { Pitch } from './pitch';

/** Distância em que a corda já soa afinada. */
export const IN_TUNE_CENTS = 4;
/** Além disso, a nota está mais perto de outra corda, ou não é corda solta. */
const REACH_CENTS = 300;
const KEEP = 7;
const NEEDED = 4;
const MIN_CLARITY = 0.9;
/** Salto que indica outra corda, e não a mesma sendo afinada. */
const JUMP_CENTS = 80;

export interface TunerReading {
  /** 0 = 6ª corda; `null` quando nenhuma corda solta está perto. */
  string: number | null;
  cents: number;
  frequency: number;
}

export function nearestString(frequency: number): { string: number; cents: number } | null {
  const distances = STANDARD_TUNING.map((midi, string) => ({ string, cents: centsFromMidi(frequency, midi) }));
  const best = distances.reduce((a, b) => (Math.abs(b.cents) < Math.abs(a.cents) ? b : a));
  return Math.abs(best.cents) <= REACH_CENTS ? best : null;
}

/** Mostra só o que várias leituras seguidas confirmam; na dúvida, não mostra nada. */
export class Tuner {
  private recent: number[] = [];

  reset(): void {
    this.recent = [];
  }

  push(pitch: Pitch | null): TunerReading | null {
    if (!pitch || pitch.clarity < MIN_CLARITY) {
      this.reset();
      return null;
    }
    const last = this.recent.at(-1);
    if (last && Math.abs(1200 * Math.log2(pitch.frequency / last)) > JUMP_CENTS) this.reset();
    this.recent = [...this.recent, pitch.frequency].slice(-KEEP);
    if (this.recent.length < NEEDED) return null;
    const frequency = median(this.recent);
    const found = nearestString(frequency);
    return { string: found?.string ?? null, cents: found?.cents ?? 0, frequency };
  }
}

export type TunerAdvice = 'afinada' | 'apertar' | 'afrouxar';
export const adviceFor = (cents: number): TunerAdvice =>
  Math.abs(cents) <= IN_TUNE_CENTS ? 'afinada' : cents < 0 ? 'apertar' : 'afrouxar';
