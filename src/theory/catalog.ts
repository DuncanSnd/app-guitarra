/** Fórmulas de escalas, modos e acordes. Nenhuma casa do braço é escrita aqui. */

import { chooseRoot, noteName, parseFormula, transpose, type Interval, type Note, type NoteNaming } from './notes';

export type PatternKind = 'escala' | 'acorde';

export interface Pattern {
  id: string;
  kind: PatternKind;
  name: string;
  /** Sufixo da cifra, só para acordes: `m7` em `Am7`. */
  suffix?: string;
  formula: readonly Interval[];
  /**
   * Fórmula que define a posição da mão. Nas escalas é a própria fórmula; nos acordes, a
   * escala de onde o arpejo sai. `null`: sem posição de 5 formas (acordes simétricos).
   */
  host: readonly Interval[] | null;
}

const scale = (id: string, name: string, formula: string): Pattern => ({
  id,
  kind: 'escala',
  name,
  formula: parseFormula(formula),
  host: parseFormula(formula),
});

export const SCALES: readonly Pattern[] = [
  scale('pent-menor', 'pentatônica menor', '1 b3 4 5 b7'),
  scale('pent-maior', 'pentatônica maior', '1 2 3 5 6'),
  scale('blues', 'blues', '1 b3 4 b5 5 b7'),
  scale('maior', 'maior (jônio)', '1 2 3 4 5 6 7'),
  scale('menor', 'menor natural (eólio)', '1 2 b3 4 5 b6 b7'),
  scale('dorico', 'dórico', '1 2 b3 4 5 6 b7'),
  scale('frigio', 'frígio', '1 b2 b3 4 5 b6 b7'),
  scale('lidio', 'lídio', '1 2 3 #4 5 6 7'),
  scale('mixolidio', 'mixolídio', '1 2 3 4 5 6 b7'),
  scale('locrio', 'lócrio', '1 b2 b3 4 b5 b6 b7'),
  scale('menor-harmonica', 'menor harmônica', '1 2 b3 4 5 b6 7'),
  scale('menor-melodica', 'menor melódica', '1 2 b3 4 5 6 7'),
];

const hostOf = (id: string): readonly Interval[] => SCALES.find((item) => item.id === id)!.formula;

const chord = (id: string, name: string, suffix: string, formula: string, host: string | null): Pattern => ({
  id,
  kind: 'acorde',
  name,
  suffix,
  formula: parseFormula(formula),
  host: host ? hostOf(host) : null,
});

export const CHORDS: readonly Pattern[] = [
  chord('M', 'maior', '', '1 3 5', 'maior'),
  chord('m', 'menor', 'm', '1 b3 5', 'menor'),
  chord('5', 'power chord', '5', '1 5', 'maior'),
  chord('7', 'com sétima', '7', '1 3 5 b7', 'mixolidio'),
  chord('maj7', 'com sétima maior', 'maj7', '1 3 5 7', 'maior'),
  chord('m7', 'menor com sétima', 'm7', '1 b3 5 b7', 'menor'),
  chord('m7b5', 'meio-diminuto', 'm7(b5)', '1 b3 b5 b7', 'locrio'),
  chord('dim', 'diminuto', 'dim', '1 b3 b5', 'locrio'),
  chord('dim7', 'diminuto com sétima', 'dim7', '1 b3 b5 bb7', null),
  chord('aug', 'aumentado', 'aum', '1 3 #5', null),
  chord('sus2', 'com segunda suspensa', 'sus2', '1 2 5', 'maior'),
  chord('sus4', 'com quarta suspensa', 'sus4', '1 4 5', 'maior'),
  chord('6', 'com sexta', '6', '1 3 5 6', 'maior'),
  chord('m6', 'menor com sexta', 'm6', '1 b3 5 6', 'dorico'),
  chord('mM7', 'menor com sétima maior', 'm(maj7)', '1 b3 5 7', 'menor-harmonica'),
  chord('9', 'com sétima e nona', '9', '1 3 5 b7 9', 'mixolidio'),
  chord('maj9', 'com sétima maior e nona', 'maj9', '1 3 5 7 9', 'maior'),
  chord('m9', 'menor com sétima e nona', 'm9', '1 b3 5 b7 9', 'menor'),
];

export const PATTERNS: readonly Pattern[] = [...SCALES, ...CHORDS];

export const findPattern = (id: string): Pattern | undefined => PATTERNS.find((item) => item.id === id);

export interface Tonality {
  pattern: Pattern;
  root: Note;
  notes: Note[];
}

/** Com a tônica já grafada: um acorde dentro de um tom, por exemplo. */
export const tonalityAt = (pattern: Pattern, root: Note): Tonality => ({
  pattern,
  root,
  notes: pattern.formula.map((interval) => transpose(root, interval)),
});

export const tonality = (pattern: Pattern, rootPitch: number): Tonality =>
  tonalityAt(pattern, chooseRoot(rootPitch, pattern.formula));

/** `A pentatônica menor` ou `C#m7`. */
export function tonalityName({ pattern, root }: Tonality, naming: NoteNaming = 'cifra'): string {
  const name = noteName(root, naming);
  return pattern.kind === 'acorde' ? `${name}${pattern.suffix}` : `${name} ${pattern.name}`;
}
