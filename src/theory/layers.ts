/** Junta as duas camadas do braço: a escala e o acorde do momento. Módulo puro. */

import { intervalBetween, noteName, degreeName, intervalName, pitchClass, type Interval, type Note, type NoteNaming } from './notes';
import { allNotes, type FretNote, type Neck } from './positions';
import type { Tonality } from './catalog';

export type LabelMode = 'notas' | 'graus' | 'intervalos';

export interface Marker extends FretNote {
  tonic: boolean;
  inScale: boolean;
  inChord: boolean;
}

export interface FretRange {
  from: number;
  to: number;
}

/** Casas ocupadas, com largura mínima para a mão não parecer espremida. */
export function rangeOf(notes: readonly FretNote[], neck: Neck, minimum = 5): FretRange {
  const frets = notes.map((item) => item.fret);
  let from = Math.min(...frets);
  let to = Math.max(...frets);
  while (to - from + 1 < minimum) {
    if (to < neck.frets) to++;
    else from--;
  }
  return { from, to };
}

/**
 * As notas do acorde que não estão na escala aparecem só na região mostrada, com símbolo
 * próprio: o C# do A7 sobre a pentatônica de Am, por exemplo.
 */
export function buildMarkers(
  root: Note,
  scale: readonly FretNote[],
  chord: Tonality | null,
  range: FretRange,
  neck: Neck,
): Marker[] {
  const tonicPitch = pitchClass(root);
  const chordPitches = new Set(chord?.notes.map(pitchClass));
  const scalePitches = new Set(scale.map((item) => item.midi % 12));

  const markers: Marker[] = scale.map((item) => ({
    ...item,
    tonic: item.midi % 12 === tonicPitch,
    inScale: true,
    inChord: chordPitches.has(item.midi % 12),
  }));
  if (!chord) return markers;

  for (const item of allNotes(chord.root, chord.pattern.formula, neck)) {
    if (scalePitches.has(item.midi % 12)) continue;
    if (item.fret < range.from || item.fret > range.to) continue;
    markers.push({
      ...item,
      interval: intervalBetween(root, item.note), // sempre em relação à tônica da escala
      tonic: false,
      inScale: false,
      inChord: true,
    });
  }
  return markers;
}

export function labelOf(note: Note, interval: Interval, mode: LabelMode, naming: NoteNaming): string {
  if (mode === 'notas') return noteName(note, naming);
  return mode === 'graus' ? degreeName(interval) : intervalName(interval);
}
