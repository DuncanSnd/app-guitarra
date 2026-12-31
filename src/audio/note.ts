/**
 * Conversão entre frequência e nota temperada (A4 = 440 Hz).
 *
 * Aqui os nomes são só cromáticos, para o leitor de altura. A grafia
 * enarmônica correta (Bb em Fá maior) é do módulo de teoria, na etapa 1.
 */

const CHROMATIC = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export function midiToFrequency(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

export function frequencyToMidi(frequency: number): number {
  return 69 + 12 * Math.log2(frequency / 440);
}

export function centsFromMidi(frequency: number, midi: number): number {
  return (frequencyToMidi(frequency) - midi) * 100;
}

export function midiName(midi: number): string {
  const pitchClass = ((midi % 12) + 12) % 12;
  return `${CHROMATIC[pitchClass]}${Math.floor(midi / 12) - 1}`;
}

export function describeFrequency(frequency: number): { midi: number; name: string; cents: number } {
  const midi = Math.round(frequencyToMidi(frequency));
  return { midi, name: midiName(midi), cents: centsFromMidi(frequency, midi) };
}

/** Cordas soltas, da 6ª para a 1ª. */
export const STANDARD_TUNING = [40, 45, 50, 55, 59, 64] as const;
