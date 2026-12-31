/**
 * Notas no braço e posições da mão, calculadas a partir da fórmula e da afinação.
 * Cordas: índice 0 = 6ª (grave), 5 = 1ª (aguda). Módulo puro.
 */

import { mod, pitchClass, transpose, type Interval, type Note } from './notes';

export interface Neck {
  /** Cordas soltas em MIDI, da 6ª para a 1ª. */
  tuning: readonly number[];
  frets: number;
}

export interface FretNote {
  string: number;
  fret: number;
  midi: number;
  note: Note;
  interval: Interval;
}

export type FingeringSystem = 'caged' | '3-por-corda';

export const SYSTEM_NAMES: Record<FingeringSystem, string> = {
  caged: '5 posições (CAGED)',
  '3-por-corda': '3 notas por corda',
};

export interface Position {
  /** 1, 2, 3… */
  number: number;
  /** Forma de acorde do CAGED; `null` em 3 notas por corda. */
  shape: string | null;
  /** Do mais grave ao mais agudo. */
  notes: FretNote[];
  /** Se a mesma posição cabe também 12 casas acima. */
  repeatsAbove: boolean;
}

interface Placed {
  string: number;
  midi: number;
}

/** Todas as notas da fórmula no braço inteiro. */
export function allNotes(root: Note, formula: readonly Interval[], neck: Neck): FretNote[] {
  const placed: Placed[] = [];
  neck.tuning.forEach((open, string) => {
    for (let fret = 0; fret <= neck.frets; fret++) placed.push({ string, midi: open + fret });
  });
  return label(placed, root, formula, neck);
}

/** Dá nome às notas que pertencem à fórmula e descarta as outras. */
function label(placed: Placed[], root: Note, formula: readonly Interval[], neck: Neck): FretNote[] {
  const byDistance = new Map(formula.map((interval) => [interval.semitones % 12, interval]));
  return placed.flatMap(({ string, midi }) => {
    const interval = byDistance.get(mod(midi - pitchClass(root), 12));
    if (!interval) return [];
    return [{ string, midi, fret: midi - neck.tuning[string]!, note: transpose(root, interval), interval }];
  });
}

const MINOR_SKELETON = [0, 3, 5, 7, 10];
const MAJOR_SKELETON = [0, 2, 4, 7, 9];
/** Ordem em que as formas aparecem subindo o braço, a partir da tônica na 6ª corda. */
const SHAPES = ['E', 'D', 'C', 'A', 'G'];

/** Notas seguidas de um conjunto, da mais grave possível na 6ª corda, a partir do índice `first`. */
function sequence(root: number, semitones: readonly number[], first: number, count: number, lowest: number): number[] {
  const start = lowest + mod(root + semitones[first]! - lowest, 12);
  return Array.from({ length: count }, (_, step) => {
    const index = first + step;
    const octave = Math.floor(index / semitones.length);
    return start + semitones[index % semitones.length]! - semitones[first]! + 12 * octave;
  });
}

/**
 * Cinco posições. A pentatônica, com duas notas por corda, é o esqueleto. Cada nota restante
 * entra na mesma corda da vizinha que está a um semitom, o que evita alongar a mão.
 * O esqueleto guia a posição mesmo quando uma nota dele não pertence à escala (a 7ª menor na
 * menor harmônica, a 5ª justa no lócrio); essa nota não é mostrada.
 */
function cagedPlacements(root: Note, host: readonly Interval[], neck: Neck): Placed[][] {
  const wanted = new Set(host.map((interval) => interval.semitones % 12));
  const minor = wanted.has(3) && !wanted.has(4);
  const skeleton = minor ? MINOR_SKELETON : MAJOR_SKELETON;
  const rootPitch = pitchClass(root);

  // Para cada nota extra: a vizinha do esqueleto e o deslocamento em relação a ela.
  const extras = [...wanted]
    .filter((semitone) => !skeleton.includes(semitone))
    .map((semitone) => {
      const below = mod(semitone - 1, 12);
      const above = mod(semitone + 1, 12);
      const options = [
        { anchor: below, shift: 1 },
        { anchor: above, shift: -1 },
      ].filter(({ anchor }) => skeleton.includes(anchor));
      const chosen = options.find(({ anchor }) => wanted.has(anchor)) ?? options[0];
      if (!chosen) throw new Error('Escala sem posição definida no sistema de 5 formas');
      return chosen;
    });

  return skeleton.map((_, first) => {
    const base = sequence(rootPitch, skeleton, first, neck.tuning.length * 2, neck.tuning[0]!);
    return base.flatMap((midi, index) => {
      const string = Math.floor(index / 2);
      const distance = mod(midi - rootPitch, 12);
      return [
        { string, midi },
        ...extras
          .filter(({ anchor }) => anchor === distance)
          .map(({ shift }) => ({ string, midi: midi + shift })),
      ];
    });
  });
}

function threePerStringPlacements(root: Note, formula: readonly Interval[], neck: Neck): Placed[][] {
  const semitones = formula.map((interval) => interval.semitones);
  return semitones.map((_, first) =>
    sequence(pitchClass(root), semitones, first, neck.tuning.length * 3, neck.tuning[0]!).map(
      (midi, index) => ({ string: Math.floor(index / 3), midi }),
    ),
  );
}

export interface PositionRequest {
  root: Note;
  formula: readonly Interval[];
  /** Escala que define a mão; ver `Pattern.host`. */
  host: readonly Interval[] | null;
  system: FingeringSystem;
  neck: Neck;
  /** Mostrar 12 casas acima, quando couber. */
  above?: boolean;
}

export const supportsThreePerString = (formula: readonly Interval[]): boolean => formula.length === 7;

export function positions(request: PositionRequest): Position[] {
  const { root, formula, host, system, neck, above = false } = request;
  if (system === '3-por-corda' && !supportsThreePerString(formula)) return [];
  if (!host) return [];
  const placements =
    system === 'caged' ? cagedPlacements(root, host, neck) : threePerStringPlacements(root, formula, neck);

  return placements.flatMap((placed, index) => {
    const notes = label(placed, root, formula, neck).sort((a, b) => a.string - b.string || a.fret - b.fret);
    const fretsUsed = notes.map((item) => item.fret);
    const low = Math.min(...fretsUsed);
    const high = Math.max(...fretsUsed);
    const octaves = [-12, 0, 12, 24].filter((shift) => low + shift >= 0 && high + shift <= neck.frets);
    const first = octaves[0];
    if (first === undefined) return []; // só acontece em um braço curto demais
    const repeatsAbove = octaves.length > 1;
    const shift = above && repeatsAbove ? octaves[1]! : first;
    return [
      {
        number: index + 1,
        shape: system === 'caged' ? SHAPES[index]! : null,
        notes: notes.map((item) => ({ ...item, fret: item.fret + shift, midi: item.midi + shift })),
        repeatsAbove,
      },
    ];
  });
}
