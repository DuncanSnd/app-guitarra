/** Acordes abertos e power chords, calculados pela afinação. Módulo puro. */

import { STANDARD_TUNING } from '../audio/note';
import { tonalityName, type Tonality } from '../theory/catalog';
import { mod, pitchClass } from '../theory/notes';
import type { StepNote } from './score';

export interface Voicing {
  chord: Tonality;
  /** Uma por corda tocada, da 6ª para a 1ª. */
  notes: StepNote[];
}

/** Só a digitação é escrita, da 6ª para a 1ª corda; as casas são calculadas. 0 = solta, x = não toca. */
const OPEN_FINGERS: Record<string, string> = {
  C: 'x32010',
  A: 'x01230',
  G: '210003',
  E: '023100',
  D: 'xx0132',
  Am: 'x02310',
  Em: '023000',
  Dm: 'xx0231',
  A7: 'x01020',
  D7: 'xx0213',
  E7: '020100',
};

/** A partir do baixo na tônica, a nota do acorde mais próxima da pestana em cada corda. */
export function openVoicing(chord: Tonality): Voicing | null {
  const fingers = OPEN_FINGERS[tonalityName(chord)];
  if (!fingers) return null;
  const pitches = chord.notes.map(pitchClass);
  const bass = [...fingers].findIndex((finger) => finger !== 'x');
  const notes = STANDARD_TUNING.flatMap((open, string): StepNote[] => {
    if (string < bass) return [];
    const wanted = string === bass ? [pitches[0]!] : pitches;
    const fret = Math.min(...wanted.map((pitch) => mod(pitch - open, 12)));
    return [{ string, fret, midi: open + fret, finger: fret === 0 ? null : Number(fingers[string]) }];
  });
  return { chord, notes };
}

/** Fundamental, quinta e oitava, com a fundamental na 6ª corda ou, se ficar alto, na 5ª. */
export function powerVoicing(chord: Tonality): Voicing {
  const root = pitchClass(chord.root);
  const onSixth = mod(root - STANDARD_TUNING[0], 12);
  const string = onSixth >= 1 && onSixth <= 8 ? 0 : 1;
  const fret = mod(root - STANDARD_TUNING[string]!, 12);
  const midi = STANDARD_TUNING[string]! + fret;
  const notes = [0, 7, 12].map((interval, index) => {
    const at = string + index;
    const place = midi + interval - STANDARD_TUNING[at]!;
    return { string: at, fret: place, midi: midi + interval, finger: place === 0 ? null : [1, 3, 4][index]! };
  });
  return { chord, notes };
}
