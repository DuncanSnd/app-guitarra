/** Metrônomo: acento por tempo e subdivisões. Módulo puro. */

import type { BandEvent } from './events';
import type { BarPlan } from './scheduler';

export type Accent = 'forte' | 'normal' | 'mudo';
export type Subdivision = 'nenhuma' | 'colcheias' | 'tercinas' | 'semicolcheias' | 'shuffle';

export const SUBDIVISION_NAMES: Record<Subdivision, string> = {
  nenhuma: 'Só os tempos',
  colcheias: 'Colcheias',
  tercinas: 'Tercinas',
  semicolcheias: 'Semicolcheias',
  shuffle: 'Shuffle',
};

const OFFSETS: Record<Subdivision, readonly number[]> = {
  nenhuma: [],
  colcheias: [1 / 2],
  tercinas: [1 / 3, 2 / 3],
  semicolcheias: [1 / 4, 1 / 2, 3 / 4],
  shuffle: [2 / 3],
};

export const MIN_BPM = 40;
export const MAX_BPM = 240;
export const clampBpm = (bpm: number): number => Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm)));

export interface MetronomeSettings {
  /** Um item por tempo do compasso. */
  accents: readonly Accent[];
  subdivision: Subdivision;
}

export const NEXT_ACCENT: Record<Accent, Accent> = { forte: 'normal', normal: 'mudo', mudo: 'forte' };

export function defaultAccents(beats: number): Accent[] {
  return Array.from({ length: beats }, (_, index) => (index === 0 ? 'forte' : 'normal'));
}

export function metronomeBar({ accents, subdivision }: MetronomeSettings): BarPlan<BandEvent> {
  const click = (beat: number, sound: 'clique-forte' | 'clique' | 'clique-fraco') => ({
    beat,
    event: { track: 'metronomo', sound, velocity: 1, beats: null } satisfies BandEvent,
  });
  return {
    beats: accents.length,
    events: accents.flatMap((accent, beat) => [
      ...(accent === 'mudo' ? [] : [click(beat, accent === 'forte' ? 'clique-forte' : 'clique')]),
      ...OFFSETS[subdivision].map((offset) => click(beat + offset, 'clique-fraco')),
    ]),
  };
}
