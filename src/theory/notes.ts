/** Notas e intervalos com grafia enarmônica correta. Módulo puro. */

export interface Note {
  /** 0 = C, 1 = D … 6 = B. */
  letter: number;
  /** -1 = bemol, 1 = sustenido; ±2 = dobrado. */
  accidental: number;
}

export interface Interval {
  /** 1 a 7; 9 para a nona. */
  degree: number;
  semitones: number;
}

export type NoteNaming = 'cifra' | 'solfejo';

const LETTER_SEMITONES = [0, 2, 4, 5, 7, 9, 11] as const;
const CIFRA = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;
const SOLFEJO = ['Dó', 'Ré', 'Mi', 'Fá', 'Sol', 'Lá', 'Si'] as const;

export const mod = (value: number, size: number): number => ((value % size) + size) % size;

export const pitchClass = (note: Note): number =>
  mod(LETTER_SEMITONES[note.letter]! + note.accidental, 12);

/** Semitons do grau na escala maior: referência para `b3`, `#4` etc. */
function majorSemitones(degree: number): number {
  return LETTER_SEMITONES[(degree - 1) % 7]! + 12 * Math.floor((degree - 1) / 7);
}

const alteration = (interval: Interval): number =>
  interval.semitones - majorSemitones(interval.degree);

const accidentalText = (value: number): string => (value < 0 ? 'b' : '#').repeat(Math.abs(value));

export function parseNote(text: string): Note {
  const match = /^([A-G])(b{0,2}|#{0,2})$/.exec(text);
  if (!match) throw new Error(`Nota inválida: ${text}`);
  const accidental = match[2]!.length * (match[2]!.startsWith('b') ? -1 : 1);
  return { letter: CIFRA.indexOf(match[1] as (typeof CIFRA)[number]), accidental: accidental || 0 };
}

export function noteName(note: Note, naming: NoteNaming = 'cifra'): string {
  return (naming === 'cifra' ? CIFRA : SOLFEJO)[note.letter]! + accidentalText(note.accidental);
}

/** Lê uma fórmula como `1 b3 4 b5 5 b7`. */
export function parseFormula(text: string): Interval[] {
  return text.split(' ').map((item) => {
    const match = /^(b{0,2}|#{0,2})(\d+)$/.exec(item);
    if (!match) throw new Error(`Intervalo inválido: ${item}`);
    const degree = Number(match[2]);
    const shift = match[1]!.length * (match[1]!.startsWith('b') ? -1 : 1);
    return { degree, semitones: majorSemitones(degree) + shift };
  });
}

/** `b3`, `#4`, `9`. */
export const degreeName = (interval: Interval): string =>
  accidentalText(alteration(interval)) + interval.degree;

/** `T`, `3m`, `5J`, `4A`, `7M`. */
export function intervalName(interval: Interval): string {
  const { degree } = interval;
  const change = alteration(interval);
  if (degree === 1 && change === 0) return 'T';
  const perfect = [1, 4, 5].includes(((degree - 1) % 7) + 1);
  const qualities: Record<number, string> = perfect
    ? { [-1]: 'D', 0: 'J', 1: 'A' }
    : { [-2]: 'D', [-1]: 'm', 0: 'M', 1: 'A' };
  const quality = qualities[change];
  if (!quality) throw new Error(`Intervalo sem nome: ${degreeName(interval)}`);
  return `${degree}${quality}`;
}

/** Cada grau usa a sua própria letra: é isso que dá Bb, e não A#, em Fá maior. */
export function transpose(root: Note, interval: Interval): Note {
  const letter = (root.letter + interval.degree - 1) % 7;
  const target = pitchClass(root) + interval.semitones;
  const accidental = mod(target - LETTER_SEMITONES[letter]! + 6, 12) - 6;
  return { letter, accidental };
}

/** Intervalo simples (dentro da oitava) entre a tônica e uma nota já grafada. */
export function intervalBetween(root: Note, note: Note): Interval {
  const degree = mod(note.letter - root.letter, 7) + 1;
  const distance = mod(pitchClass(note) - pitchClass(root), 12);
  // Aproxima da referência do grau, para Cb sobre C ser 1b, e não 11 semitons acima.
  const change = mod(distance - majorSemitones(degree) + 6, 12) - 6;
  return { degree, semitones: majorSemitones(degree) + change };
}

/** Em empate de acidentes, a grafia mais comum na guitarra. */
const COMMON_BLACK_KEYS = ['C#', 'Eb', 'F#', 'G#', 'Bb'];

/** Escolhe a tônica (C# ou Db, por exemplo) que deixa a fórmula com menos acidentes. */
export function chooseRoot(pitch: number, formula: readonly Interval[]): Note {
  const natural = LETTER_SEMITONES.findIndex((semitones) => semitones === pitch);
  if (natural >= 0) return { letter: natural, accidental: 0 };

  const candidates: Note[] = [];
  for (let letter = 0; letter < 7; letter++) {
    for (const accidental of [-1, 1]) {
      if (pitchClass({ letter, accidental }) === pitch) candidates.push({ letter, accidental });
    }
  }
  const cost = (root: Note): number =>
    formula.reduce((sum, interval) => sum + Math.abs(transpose(root, interval).accidental), 0) -
    (COMMON_BLACK_KEYS.includes(noteName(root)) ? 0.5 : 0);
  return candidates.reduce((best, next) => (cost(next) < cost(best) ? next : best));
}

/** Nome simples de uma nota fora da escala, com o mesmo tipo de acidente da tonalidade. */
export function plainNote(pitch: number, preferFlats: boolean): Note {
  const natural = LETTER_SEMITONES.findIndex((semitones) => semitones === mod(pitch, 12));
  if (natural >= 0) return { letter: natural, accidental: 0 };
  const accidental = preferFlats ? -1 : 1;
  const letter = LETTER_SEMITONES.findIndex(
    (semitones) => mod(semitones + accidental, 12) === mod(pitch, 12),
  );
  return { letter, accidental };
}
