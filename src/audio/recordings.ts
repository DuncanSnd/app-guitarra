/**
 * Sons gravados: qual arquivo toca cada som. Módulo puro.
 * A lista vem de `tools/preparar-sons.mjs`; fontes e licenças em `docs/fontes-de-som.md`.
 */

import type { Sound } from '../music/events';
import catalog from './recordings.json';

/** Sem gravação, ou se ela não carregar, vale a síntese. */
export const KITS = ['gravados', 'sintetizados'] as const;
export type Kit = (typeof KITS)[number];

/** Nome → nota gravada → número de versões. A percussão usa a nota 0. */
const RECORDINGS: Partial<Record<string, Partial<Record<string, number>>>> = catalog;

export interface Recording {
  file: string;
  /** Quanto mudar a altura ao tocar. */
  semitones: number;
}

/** Versões gravadas de um som, da nota mais próxima; lista vazia se não houver. */
export function recordingsOf(sound: Sound): Recording[] {
  const name = typeof sound === 'string' ? sound : `${sound.timbre}${sound.muted ? '-abafada' : ''}`;
  const midi = typeof sound === 'string' ? 0 : sound.midi;
  const notes = RECORDINGS[name];
  if (!notes) return [];
  const nearest = Object.keys(notes)
    .map(Number)
    .reduce((best, note) => (Math.abs(note - midi) < Math.abs(best - midi) ? note : best));
  return Array.from({ length: notes[nearest]! }, (_, version) => ({
    file: `${name}-${nearest}-${version}.ogg`,
    semitones: midi - nearest,
  }));
}
