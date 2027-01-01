/**
 * Partitura de um exercício: o que tocar em cada instante. Módulo puro.
 * As casas vêm sempre das posições calculadas em `theory/`, nunca escritas à mão.
 */

import type { FretNote } from '../theory/positions';

export const BEATS = 4;

export interface StepNote {
  /** 0 = 6ª corda. */
  string: number;
  fret: number;
  midi: number;
  /** 1 a 4; `null` = corda solta. */
  finger: number | null;
}

/** Como a nota nasce da anterior sem palhetada: hammer-on, pull-off ou slide. */
export type Link = 'h' | 'p' | '/' | null;

export interface Step {
  beat: number;
  beats: number;
  notes: StepNote[];
  stroke: 'baixo' | 'cima' | null;
  link: Link;
  /** Palma da mão sobre as cordas. */
  palm: boolean;
  /** Mão esquerda só encostada: som seco, sem nota. */
  dead: boolean;
}

export interface Score {
  bars: number;
  steps: Step[];
}

/** Uma nota da lista, pelo índice; com duração própria ou ligada à anterior. */
export interface Move {
  index: number;
  beats?: number;
  link?: Link;
}

const range = (count: number): number[] => Array.from({ length: count }, (_, index) => index);
const plain = (indexes: readonly number[]): Move[] => indexes.map((index) => ({ index }));

// Caminhos pela lista de notas, da mais grave (0) à mais aguda.

export const upDown = (count: number): Move[] => plain([...range(count), ...range(count - 1).reverse()]);

/** Da tônica ao topo, daí à nota mais grave e de volta à tônica. */
export const fromTonic = (count: number, tonic: number): Move[] =>
  plain([...range(count).slice(tonic), ...range(count - 1).reverse(), ...range(tonic + 1).slice(1)]);

/** 1-2-3, 2-3-4, 3-4-5…, subindo; com `back`, desce do mesmo jeito. */
export function groups(count: number, size: number, back: boolean): Move[] {
  const up = range(count - size + 1).flatMap((first) => range(size).map((step) => first + step));
  const down = up.map((index) => count - 1 - index);
  // Só subindo, a última nota se repete longa, para a frase terminar.
  return back ? plain([...up, ...down]) : plain([...up, count - 1]);
}

/** 1-3, 2-4, 3-5… e de volta: terças na escala de 7 notas, saltos na pentatônica. */
export const skips = (count: number): Move[] => {
  const up = range(count - 2).flatMap((first) => [first, first + 2]);
  return plain([...up, ...up.map((index) => count - 1 - index)]);
};

/** De uma tônica à outra e de volta; depois, a oitava seguinte. */
export function betweenTonics(tonics: readonly number[]): Move[] {
  return tonics.slice(0, -1).flatMap((low, turn) => {
    const high = tonics[turn + 1]!;
    const up = range(high - low + 1).map((step) => low + step);
    const trip = [...up, ...up.slice(0, -1).reverse()];
    return trip.map((index, at) => ({ index, ...(at === trip.length - 1 && { beats: 1 }) }));
  });
}

/** Quatro vezes cada nota, depois duas, depois uma. */
export const repeated = (low: number, high: number): Move[] =>
  plain([low, low, low, low, high, high, high, high, low, low, high, high, low, high, low, high]);

/** As duas notas de cada corda, ligadas. `up`: hammer-on, da 6ª à 1ª; senão, pull-off, da 1ª à 6ª. */
export function linkedPairs(strings: readonly (readonly [number, number])[], up: boolean): Move[] {
  const order = up ? strings : [...strings].reverse();
  return order.flatMap(([low, high]) => {
    const pair: Move[] = up ? [{ index: low }, { index: high, link: 'h' }] : [{ index: high }, { index: low, link: 'p' }];
    return [...pair, ...pair];
  });
}

/** Grave, hammer-on e pull-off em uma só palhetada. */
export const linkedTriplets = (strings: readonly (readonly [number, number])[]): Move[] =>
  strings.flatMap(([low, high]) => {
    const group: Move[] = [{ index: low }, { index: high, link: 'h' }, { index: low, link: 'p' }];
    return [...group, ...group];
  });

/** De cada nota à seguinte com slide, subindo e descendo. */
export function slides(count: number): Move[] {
  const up = range(count - 1).map((low) => [low, low + 1]);
  const down = [...up].reverse().map(([low, high]) => [high!, low!]);
  return [...up, ...down].flatMap(([from, to]) => [{ index: from! }, { index: to!, link: '/' as const }]);
}

/** Pares de índices que ficam na mesma corda, em uma posição com duas notas por corda. */
export function pairsByString(notes: readonly FretNote[]): (readonly [number, number])[] {
  return [0, 1, 2, 3, 4, 5].map((string) => {
    const indexes = notes.flatMap((note, index) => (note.string === string ? [index] : []));
    return [indexes[0]!, indexes.at(-1)!] as const;
  });
}

/**
 * Dedos de uma posição: um por casa. Se a posição passa de 4 casas, a mão se desloca uma casa
 * nas cordas que pedem; se uma só corda passa de 4, o dedo 1 e o 4 se abrem.
 */
export function positionFingers(notes: readonly FretNote[]): StepNote[] {
  const frets = notes.map((note) => note.fret);
  const low = Math.min(...frets.filter((fret) => fret > 0), 99);
  const perString = new Map<number, number[]>();
  for (const { string, fret } of notes) if (fret > 0) perString.set(string, [...(perString.get(string) ?? []), fret]);
  const fits = (used: readonly number[], base: number): boolean => Math.min(...used) >= base && Math.max(...used) <= base + 3;
  const bases = [low, low + 1, low + 2];
  const count = (base: number): number => [...perString.values()].filter((used) => fits(used, base)).length;
  const main = bases.reduce((best, base) => (count(base) > count(best) ? base : best));

  return notes.map(({ string, fret, midi }) => {
    if (fret === 0) return { string, fret, midi, finger: null };
    const used = perString.get(string)!;
    const base = [main, ...bases].find((option) => fits(used, option));
    if (base !== undefined) return { string, fret, midi, finger: fret - base + 1 };
    const first = Math.min(...used);
    const finger = fret === first ? 1 : fret === Math.max(...used) ? 4 : fret - first <= 2 ? 2 : 3;
    return { string, fret, midi, finger };
  });
}

/** Dedos em uma corda só: duas notas por lugar da mão. */
export const singleStringFingers = (notes: readonly FretNote[]): StepNote[] =>
  notes.map(({ string, fret, midi }, index) => {
    const partner = index % 2 === 1 ? notes[index - 1]! : null;
    return { string, fret, midi, finger: partner ? Math.min(4, fret - partner.fret + 1) : 1 };
  });

const whole = (beat: number): boolean => Math.abs(beat - Math.round(beat)) < 1e-6;
const halfBeat = (beat: number): boolean => whole(beat * 2);

export interface Writing {
  notes: readonly StepNote[];
  moves: readonly Move[];
  /** Durações em tempos, repetidas em ciclo. */
  rhythm: readonly number[];
  dead?: boolean;
}

/** Distribui as notas no tempo e decide o sentido da palhetada. */
export function write({ notes, moves, rhythm, dead = false }: Writing): Score {
  const linked = moves.some((move) => move.link);
  const evenTriplets = rhythm.every((beats) => Math.abs(beats - 1 / 3) < 1e-6);
  let beat = 0;
  const steps = moves.map(({ index, beats, link = null }, order): Step => {
    const length = beats ?? rhythm[order % rhythm.length]!;
    // Para baixo no tempo, para cima entre eles. Em tercinas, alterna sem parar.
    const down = evenTriplets && !linked ? order % 2 === 0 : whole(beat) || (halfBeat(beat) && rhythm.includes(1 / 4));
    const step: Step = {
      beat: Math.round(beat * 12) / 12,
      beats: length,
      notes: [notes[index]!],
      stroke: link ? null : down ? 'baixo' : 'cima',
      link,
      palm: false,
      dead,
    };
    beat += length;
    return step;
  });
  const bars = Math.ceil(beat / BEATS - 1e-6);
  const last = steps.at(-1)!;
  last.beats = bars * BEATS - last.beat;
  return { bars, steps };
}

/**
 * Acordes, um por compasso. No ritmo, cada letra é uma colcheia:
 * B para baixo, C para cima, M para baixo com a palma abafando, ponto sustenta.
 */
export function strum(chords: readonly (readonly StepNote[])[], patterns: readonly string[]): Score {
  const steps = chords.flatMap((notes, bar) => {
    const pattern = patterns[bar % patterns.length]!;
    const hits = [...pattern].flatMap((token, at) => (token === '.' ? [] : [{ token, at }]));
    return hits.map(
      ({ token, at }, order): Step => ({
        beat: bar * BEATS + at / 2,
        beats: ((hits[order + 1]?.at ?? pattern.length) - at) / 2,
        notes: [...notes],
        stroke: token === 'C' ? 'cima' : 'baixo',
        link: null,
        palm: token === 'M',
        dead: false,
      }),
    );
  });
  return { bars: chords.length, steps };
}
