/** Nota sintetizada simples, sem samples. Os timbres de verdade são da etapa 2. */

import { midiToFrequency } from './note';

export function addTone(
  target: Float32Array,
  sampleRate: number,
  midi: number,
  start: number,
  duration: number,
  amplitude: number,
  decay: number,
): void {
  const frequency = midiToFrequency(midi);
  const first = Math.round(start * sampleRate);
  const count = Math.min(Math.round(duration * sampleRate), target.length - first);
  for (let i = 0; i < count; i++) {
    const t = i / sampleRate;
    const edge = Math.min(1, i / (0.002 * sampleRate), (count - i) / (0.01 * sampleRate));
    let value = 0;
    for (let harmonic = 1; harmonic <= 6; harmonic++) {
      if (frequency * harmonic > sampleRate * 0.45) break;
      value += Math.sin(2 * Math.PI * frequency * harmonic * t) / harmonic ** 1.5;
    }
    target[first + i]! += amplitude * edge * Math.exp(-decay * t) * value;
  }
}

export function createNote(sampleRate: number, midi: number): Float32Array {
  const duration = 1.4;
  const samples = new Float32Array(Math.round(sampleRate * duration));
  addTone(samples, sampleRate, midi, 0, duration, 0.3, 3);
  return samples;
}
