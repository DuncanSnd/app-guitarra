import { describe, expect, test } from 'vitest';
import { STANDARD_TUNING } from '../audio/note';
import { CHORDS, findPattern, PATTERNS, SCALES, tonality, tonalityName } from './catalog';
import { buildMarkers, rangeOf } from './layers';
import { degreeName, intervalBetween, intervalName, noteName, parseFormula, parseNote, pitchClass, transpose } from './notes';
import { allNotes, positions, supportsThreePerString, type FingeringSystem, type FretNote, type Neck } from './positions';

const neck: Neck = { tuning: STANDARD_TUNING, frets: 22 };
const TONICS = Array.from({ length: 12 }, (_, pitch) => pitch);

const get = (id: string, root: string) => tonality(findPattern(id)!, pitchClass(parseNote(root)));
const spell = (id: string, root: string): string => get(id, root).notes.map((note) => noteName(note)).join(' ');

const place = (id: string, root: string, system: FingeringSystem = 'caged', above = false) => {
  const tone = get(id, root);
  return positions({ root: tone.root, formula: tone.pattern.formula, host: tone.pattern.host, system, neck, above });
};

/** `5-8 | 5-7 | …`, da 6ª para a 1ª corda. */
const frets = (notes: readonly FretNote[]): string =>
  STANDARD_TUNING.map((_, string) =>
    notes.filter((item) => item.string === string).map((item) => item.fret).join('-'),
  ).join(' | ');

describe('grafia', () => {
  test.each([
    ['maior', 'F', 'F G A Bb C D E'],
    ['blues', 'A', 'A C D Eb E G'],
    ['dorico', 'D', 'D E F G A B C'],
    ['mixolidio', 'G', 'G A B C D E F'],
    ['lidio', 'C', 'C D E F# G A B'],
    ['menor-harmonica', 'A', 'A B C D E F G#'],
    ['pent-menor', 'A', 'A C D E G'],
    ['locrio', 'B', 'B C D E F G A'],
    ['frigio', 'E', 'E F G A B C D'],
    ['maior', 'C#', 'Db Eb F Gb Ab Bb C'],
    ['menor', 'C#', 'C# D# E F# G# A B'],
    ['maior', 'F#', 'F# G# A# B C# D# E#'],
    ['menor-harmonica', 'G#', 'G# A# B C# D# E F##'],
    ['7', 'A', 'A C# E G'],
    ['dim7', 'C', 'C Eb Gb Bbb'],
    ['maj9', 'D', 'D F# A C# E'],
  ])('%s em %s: %s', (id, root, expected) => {
    expect(spell(id, root)).toBe(expected);
  });

  test('toda escala de 7 notas usa cada letra uma vez, nos 12 tons', () => {
    for (const pattern of SCALES.filter((item) => item.formula.length === 7)) {
      for (const pitch of TONICS) {
        const { notes } = tonality(pattern, pitch);
        expect(new Set(notes.map((note) => note.letter)).size, `${pattern.id} ${pitch}`).toBe(7);
      }
    }
  });

  test('a grafia preserva a altura e nunca passa de dois acidentes', () => {
    for (const pattern of PATTERNS) {
      for (const pitch of TONICS) {
        const { notes } = tonality(pattern, pitch);
        notes.forEach((note, index) => {
          expect(pitchClass(note)).toBe((pitch + pattern.formula[index]!.semitones) % 12);
          expect(Math.abs(note.accidental)).toBeLessThanOrEqual(2);
        });
      }
    }
  });

  test('nomes em cifra e em Dó, Ré, Mi', () => {
    expect(tonalityName(get('pent-menor', 'A'))).toBe('A pentatônica menor');
    expect(tonalityName(get('m7', 'C#'))).toBe('C#m7');
    expect(tonalityName(get('m7', 'C#'), 'solfejo')).toBe('Dó#m7');
    expect(noteName(parseNote('Bb'), 'solfejo')).toBe('Sib');
  });

  test('nomes de graus e intervalos', () => {
    const formula = parseFormula('1 b2 2 b3 3 4 #4 b5 5 #5 b6 6 bb7 b7 7 9');
    expect(formula.map(degreeName).join(' ')).toBe('1 b2 2 b3 3 4 #4 b5 5 #5 b6 6 bb7 b7 7 9');
    expect(formula.map(intervalName).join(' ')).toBe('T 2m 2M 3m 3M 4J 4A 5D 5J 5A 6m 6M 7D 7m 7M 9M');
  });

  test('intervalo entre notas desfaz a transposição', () => {
    for (const root of ['C', 'F#', 'Eb', 'B'].map(parseNote)) {
      for (const interval of parseFormula('1 b2 2 b3 3 4 #4 b5 5 #5 b6 6 bb7 b7 7')) {
        expect(intervalBetween(root, transpose(root, interval))).toEqual(interval);
      }
    }
  });
});

describe('posições', () => {
  test('Am pentatônica, posição 1', () => {
    expect(frets(place('pent-menor', 'A')[0]!.notes)).toBe('5-8 | 5-7 | 5-7 | 5-7 | 5-8 | 5-8');
  });

  test('A blues, posição 1: Eb na 5ª corda, casa 6, e na 3ª corda, casa 8', () => {
    const { notes } = place('blues', 'A')[0]!;
    expect(frets(notes)).toBe('5-8 | 5-6-7 | 5-7 | 5-7-8 | 5-8 | 5-8');
    const flatFive = notes.filter((item) => noteName(item.note) === 'Eb');
    expect(flatFive.map(({ string, fret }) => [6 - string, fret])).toEqual([[5, 6], [3, 8]]);
  });

  test('as 5 posições de Am pentatônica', () => {
    expect(place('pent-menor', 'A').map((item) => frets(item.notes))).toEqual([
      '5-8 | 5-7 | 5-7 | 5-7 | 5-8 | 5-8',
      '8-10 | 7-10 | 7-10 | 7-9 | 8-10 | 8-10',
      '10-12 | 10-12 | 10-12 | 9-12 | 10-13 | 10-12',
      '0-3 | 0-3 | 0-2 | 0-2 | 1-3 | 0-3',
      '3-5 | 3-5 | 2-5 | 2-5 | 3-5 | 3-5',
    ]);
  });

  test('as 5 posições de G maior', () => {
    expect(place('maior', 'G').map((item) => frets(item.notes))).toEqual([
      '2-3-5 | 2-3-5 | 2-4-5 | 2-4-5 | 3-5 | 2-3-5',
      '5-7-8 | 5-7 | 4-5-7 | 4-5-7 | 5-7-8 | 5-7-8',
      '7-8-10 | 7-9-10 | 7-9-10 | 7-9 | 7-8-10 | 7-8-10',
      '10-12 | 9-10-12 | 9-10-12 | 9-11-12 | 10-12-13 | 10-12',
      '12-14-15 | 12-14-15 | 12-14 | 11-12-14 | 12-13-15 | 12-14-15',
    ]);
  });

  test('A menor harmônica, posição 1', () => {
    expect(frets(place('menor-harmonica', 'A')[0]!.notes)).toBe('4-5-7-8 | 5-7-8 | 6-7 | 4-5-7 | 5-6 | 4-5-7-8');
  });

  test('G maior em 3 notas por corda, padrão 1', () => {
    const list = place('maior', 'G', '3-por-corda');
    expect(list).toHaveLength(7);
    expect(frets(list[0]!.notes)).toBe('3-5-7 | 3-5-7 | 4-5-7 | 4-5-7 | 5-7-8 | 5-7-8');
  });

  test('arpejo de Am7 na posição 1 usa só notas do acorde', () => {
    expect(frets(place('m7', 'A')[0]!.notes)).toBe('5-8 | 7 | 5-7 | 5 | 5-8 | 5-8');
  });

  test('uma posição pode ser vista 12 casas acima, quando cabe', () => {
    expect(place('pent-menor', 'A')[0]!.repeatsAbove).toBe(true);
    expect(frets(place('pent-menor', 'A', 'caged', true)[0]!.notes)).toBe(
      '17-20 | 17-19 | 17-19 | 17-19 | 17-20 | 17-20',
    );
    expect(place('maior', 'G')[3]!.repeatsAbove).toBe(false);
  });

  test('nos 12 tons: notas seguidas, sem falha nem repetição, ao alcance da mão', () => {
    for (const pattern of SCALES) {
      for (const pitch of TONICS) {
        const tone = tonality(pattern, pitch);
        const allowed = new Set(tone.notes.map(pitchClass));
        for (const system of ['caged', '3-por-corda'] as const) {
          const list = positions({ root: tone.root, formula: pattern.formula, host: pattern.host, system, neck });
          const expected = system === 'caged' ? 5 : supportsThreePerString(pattern.formula) ? 7 : 0;
          const name = `${tonalityName(tone)} ${system}`;
          expect(list, name).toHaveLength(expected);
          for (const { notes } of list) {
            for (let i = 0; i < notes.length; i++) {
              const { string, fret, midi } = notes[i]!;
              expect(midi, name).toBe(STANDARD_TUNING[string]! + fret);
              expect(fret, name).toBeGreaterThanOrEqual(0);
              expect(fret, name).toBeLessThanOrEqual(22);
              expect(allowed.has(midi % 12), name).toBe(true);
              if (i === 0) continue;
              // A próxima nota da escala, e nenhuma outra, vem em seguida.
              let next = notes[i - 1]!.midi + 1;
              while (!allowed.has(next % 12)) next++;
              expect(midi, name).toBe(next);
            }
            const used = notes.map((item) => item.fret);
            const span = Math.max(...used) - Math.min(...used);
            expect(span, name).toBeLessThanOrEqual(system === 'caged' ? 5 : 7);
          }
        }
      }
    }
  });
});

describe('braço inteiro', () => {
  test('toda nota mostrada pertence ao padrão, e nenhuma falta, nos 12 tons', () => {
    for (const pattern of PATTERNS) {
      for (const pitch of TONICS) {
        const { root, notes } = tonality(pattern, pitch);
        const allowed = new Set(notes.map(pitchClass));
        const shown = allNotes(root, pattern.formula, neck);
        const keys = new Set(shown.map((item) => `${item.string}-${item.fret}`));
        for (const item of shown) {
          expect(allowed.has(item.midi % 12)).toBe(true);
          expect(pitchClass(item.note)).toBe(item.midi % 12);
        }
        STANDARD_TUNING.forEach((open, string) => {
          for (let fret = 0; fret <= 22; fret++) {
            expect(keys.has(`${string}-${fret}`)).toBe(allowed.has((open + fret) % 12));
          }
        });
      }
    }
  });

  test('acordes simétricos não inventam posição', () => {
    for (const pattern of CHORDS.filter((item) => item.host === null)) {
      const tone = tonality(pattern, 0);
      expect(positions({ root: tone.root, formula: pattern.formula, host: null, system: 'caged', neck })).toEqual([]);
    }
  });
});

describe('camada do acorde', () => {
  test('o C# do A7 aparece fora da pentatônica de Am, só na região mostrada', () => {
    const { root } = get('pent-menor', 'A');
    const { notes } = place('pent-menor', 'A')[0]!;
    const markers = buildMarkers(root, notes, get('7', 'A'), rangeOf(notes, neck), neck);

    const outside = markers.filter((item) => !item.inScale);
    // A região tem 5 casas (5 a 9). O C# da 4ª corda (casa 11) e o da 5ª (casa 4) ficam fora.
    expect(outside.map((item) => [6 - item.string, item.fret])).toEqual([[6, 9], [3, 6], [1, 9]]);
    for (const item of outside) {
      expect(noteName(item.note)).toBe('C#');
      expect(intervalName(item.interval)).toBe('3M');
    }
    const inside = new Set(markers.filter((item) => item.inScale && item.inChord).map((item) => noteName(item.note)));
    expect([...inside].sort()).toEqual(['A', 'E', 'G']);
    expect(markers.filter((item) => item.tonic).every((item) => noteName(item.note) === 'A')).toBe(true);
  });
});
