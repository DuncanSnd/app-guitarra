/** Biblioteca de progressões, em graus. Transponível para os 12 tons. Módulo puro. */

import { findPattern, tonalityAt, tonalityName, type Tonality } from '../theory/catalog';
import { chooseRoot, parseFormula, transpose, type Note, type NoteNaming } from '../theory/notes';
import type { StyleId } from './styles';

export interface Progression {
  id: string;
  /** Tônica original: 9 = A. */
  tonic: number;
  /** Um acorde por compasso: grau da fundamental e tipo, como `b7:M`. */
  bars: readonly string[];
  /** Escalas que funcionam; a primeira é a sugerida. */
  scales: readonly string[];
  style: StyleId;
  /** Nome do modo, quando a progressão existe para mostrá-lo. */
  mode?: string;
}

const define = (item: Omit<Progression, 'bars'> & { bars: string }): Progression => ({
  ...item,
  bars: item.bars.split(' '),
});

export const PROGRESSIONS: readonly Progression[] = [
  define({ id: 'am-g', tonic: 9, bars: '1:m 1:m b7:M b7:M', scales: ['pent-menor', 'menor', 'dorico'], style: 'rock' }),
  define({ id: 'am-f-g', tonic: 9, bars: '1:m 1:m b6:M b7:M', scales: ['pent-menor', 'menor'], style: 'rock' }),
  define({
    id: 'blues',
    tonic: 9,
    bars: '1:7 1:7 1:7 1:7 4:7 4:7 1:7 1:7 5:7 4:7 1:7 5:7',
    scales: ['blues', 'pent-menor', 'mixolidio'],
    style: 'shuffle',
  }),
  define({ id: 'g-d-em-c', tonic: 7, bars: '1:M 5:M 6:m 4:M', scales: ['maior', 'pent-maior'], style: 'balada' }),
  define({ id: 'dm7-g7', tonic: 2, bars: '1:m7 1:m7 4:7 4:7', scales: ['dorico', 'pent-menor'], style: 'funk', mode: 'dórico' }),
  define({ id: 'g-f', tonic: 7, bars: '1:M 1:M b7:M b7:M', scales: ['mixolidio', 'pent-maior'], style: 'rock', mode: 'mixolídio' }),
  define({ id: 'cmaj7-d', tonic: 0, bars: '1:maj7 1:maj7 2:M 2:M', scales: ['lidio', 'pent-maior'], style: 'bossa', mode: 'lídio' }),
  define({
    id: 'am-dm-e7',
    tonic: 9,
    bars: '1:m 4:m 5:7 1:m',
    scales: ['menor-harmonica', 'pent-menor'],
    style: 'bossa',
    mode: 'menor harmônica',
  }),
];

export const findProgression = (id: string): Progression | undefined =>
  PROGRESSIONS.find((item) => item.id === id);

/** A grafia da tônica segue a primeira escala de 7 notas da lista, para os acordes combinarem. */
export function progressionRoot(progression: Progression, pitch: number): Note {
  const scales = progression.scales.map((id) => findPattern(id)!);
  return chooseRoot(pitch, (scales.find((item) => item.formula.length === 7) ?? scales[0]!).formula);
}

export function progressionChords(progression: Progression, pitch: number): Tonality[] {
  const root = progressionRoot(progression, pitch);
  return progression.bars.map((bar) => {
    const [degree, type] = bar.split(':') as [string, string];
    return tonalityAt(findPattern(type)!, transpose(root, parseFormula(degree)[0]!));
  });
}

/** `Dm7 – G7 (dórico)` ou `Blues de 12 compassos em A7`. */
export function progressionName(progression: Progression, pitch: number, naming: NoteNaming = 'cifra'): string {
  const names = progressionChords(progression, pitch).map((chord) => tonalityName(chord, naming));
  if (progression.id === 'blues') return `Blues de 12 compassos em ${names[0]}`;
  const text = [...new Set(names)].join(' – ');
  return progression.mode ? `${text} (${progression.mode})` : text;
}