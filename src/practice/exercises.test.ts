import { describe, expect, test } from 'vitest';
import { STANDARD_TUNING } from '../audio/note';
import { findProgression } from '../music/progressions';
import { findPattern, tonality, tonalityName } from '../theory/catalog';
import { pitchClass } from '../theory/notes';
import { openVoicing, powerVoicing } from './chords';
import { EXERCISES, findExercise } from './exercises';
import { BEATS } from './score';
import { UNITS } from './units';

const steps = (id: string) => findExercise(id)!.score.steps;
const places = (id: string) => steps(id).map(({ notes }) => `${6 - notes[0]!.string}:${notes[0]!.fret}`);

describe('partituras', () => {
  test.each(EXERCISES.map((item) => [item.id, item] as const))('%s: completa, tocável e dentro da escala', (_, exercise) => {
    const { score, scale, bpm, goal, mistake } = exercise;
    expect(goal && mistake).toBeTruthy();
    expect(bpm.start).toBeLessThanOrEqual(bpm.target);
    expect(score.bars).toBeLessThanOrEqual(8);

    let beat = 0;
    for (const step of score.steps) {
      expect(step.beat).toBeCloseTo(beat, 1); // sem buraco nem sobreposição
      beat = step.beat + step.beats;
      for (const note of step.notes) {
        expect(note.midi).toBe(STANDARD_TUNING[note.string]! + note.fret);
        expect(note.fret).toBeGreaterThanOrEqual(0);
        expect(note.fret).toBeLessThanOrEqual(22);
        if (note.fret === 0) expect(note.finger).toBeNull();
        else expect([1, 2, 3, 4]).toContain(note.finger);
        if (scale) expect(scale.tonality.notes.map(pitchClass)).toContain(note.midi % 12);
      }
      // Nota ligada não se palheta; as outras, sempre.
      expect(step.stroke === null).toBe(step.link !== null);
    }
    expect(beat).toBeCloseTo(score.bars * BEATS, 5);
  });

  test('dedos: nunca um dedo mais alto em casa mais baixa da mesma corda', () => {
    for (const { id, score } of EXERCISES) {
      if (id === 't-slide' || id === 'aq-abafado') continue;
      for (const [index, step] of score.steps.entries()) {
        const before = score.steps[index - 1];
        if (!before || step.notes.length > 1 || before.notes[0]!.string !== step.notes[0]!.string) continue;
        const [a, b] = [before.notes[0]!, step.notes[0]!];
        // Notas vizinhas a mais de 4 casas pedem mudança de lugar da mão.
        if (!a.finger || !b.finger || Math.abs(a.fret - b.fret) > 3 || id === 'e-maior5-corda') continue;
        expect(Math.sign(a.finger - b.finger), `${id}, nota ${index}`).toBe(Math.sign(a.fret - b.fret));
      }
    }
  });

  test('nota ligada fica na mesma corda da anterior e no sentido certo', () => {
    for (const { id, score } of EXERCISES) {
      score.steps.forEach((step, index) => {
        if (!step.link) return;
        const [from, to] = [score.steps[index - 1]!.notes[0]!, step.notes[0]!];
        expect(to.string, id).toBe(from.string);
        if (step.link === 'h') expect(to.fret, id).toBeGreaterThan(from.fret);
        if (step.link === 'p') expect(to.fret, id).toBeLessThan(from.fret);
      });
    }
  });

  test('pentatônica de Am, posição 1, sobe e desce nas casas certas', () => {
    expect(places('e-menor-1').slice(0, 12)).toEqual([
      '6:5', '6:8', '5:5', '5:7', '4:5', '4:7', '3:5', '3:7', '2:5', '2:8', '1:5', '1:8',
    ]);
    expect(steps('e-menor-1').slice(0, 4).map((step) => step.stroke)).toEqual(['baixo', 'cima', 'baixo', 'cima']);
  });

  test('escala maior começa e termina na tônica', () => {
    for (const id of ['e-maior-1', 'e-maior-4']) {
      const list = steps(id);
      expect(list[0]!.notes[0]!.midi % 12).toBe(7);
      expect(list.at(-1)!.notes[0]!.midi).toBe(list[0]!.notes[0]!.midi);
    }
  });

  test('tercinas alternam sem recomeçar no tempo', () => {
    expect(steps('t-tercinas').slice(0, 6).map((step) => step.stroke)).toEqual(['baixo', 'cima', 'baixo', 'cima', 'baixo', 'cima']);
  });
});

describe('acordes', () => {
  const shape = (name: string, type: string, pitch: number): string => {
    const voicing = openVoicing(tonality(findPattern(type)!, pitch))!;
    expect(tonalityName(voicing.chord)).toBe(name);
    return STANDARD_TUNING.map((_, string) => voicing.notes.find((note) => note.string === string)?.fret ?? 'x').join('');
  };

  test('as casas calculadas são as formas abertas conhecidas', () => {
    expect(shape('G', 'M', 7)).toBe('320003');
    expect(shape('C', 'M', 0)).toBe('x32010');
    expect(shape('D', 'M', 2)).toBe('xx0232');
    expect(shape('A', 'M', 9)).toBe('x02220');
    expect(shape('E', 'M', 4)).toBe('022100');
    expect(shape('Am', 'm', 9)).toBe('x02210');
    expect(shape('Em', 'm', 4)).toBe('022000');
    expect(shape('Dm', 'm', 2)).toBe('xx0231');
    expect(shape('A7', '7', 9)).toBe('x02020');
    expect(shape('D7', '7', 2)).toBe('xx0212');
    expect(shape('E7', '7', 4)).toBe('020100');
  });

  test('casa pressionada tem dedo, e corda solta não', () => {
    for (const [type, pitches] of [['M', [0, 2, 4, 7, 9]], ['m', [2, 4, 9]], ['7', [2, 4, 9]]] as const) {
      for (const pitch of pitches) {
        for (const note of openVoicing(tonality(findPattern(type)!, pitch))!.notes) {
          expect(note.fret === 0).toBe(note.finger === null);
          if (note.fret > 0) expect([1, 2, 3, 4]).toContain(note.finger);
        }
      }
    }
  });

  test('power chord nos 12 tons: fundamental, quinta e oitava, sem passar da casa 8', () => {
    for (let pitch = 0; pitch < 12; pitch++) {
      const { notes } = powerVoicing(tonality(findPattern('5')!, pitch));
      expect(notes.map((note) => note.midi - notes[0]!.midi)).toEqual([0, 7, 12]);
      expect(notes[0]!.midi % 12).toBe(pitch);
      expect(notes[0]!.fret).toBeLessThanOrEqual(8);
    }
  });
});

test('currículo: tudo o que as unidades citam existe', () => {
  const used = new Set<string>();
  for (const unit of UNITS) {
    for (const [block, ids] of [['aquecimento', unit.warmups], ['escala', unit.scales], ['tecnica', unit.techniques]] as const) {
      expect(ids.length).toBeGreaterThanOrEqual(2);
      for (const id of ids) {
        expect(findExercise(id)?.block, id).toBe(block);
        used.add(id);
      }
    }
    for (const jam of unit.jams) {
      const progression = findProgression(jam.progressionId)!;
      expect(progression.scales, unit.id).toContain(jam.scaleId);
      if (jam.shapes === 'abertos') {
        for (const bar of progression.bars) expect(bar).toBeTruthy();
      }
    }
  }
  const unused = EXERCISES.filter((item) => item.block !== 'diagnostico' && !used.has(item.id)).map((item) => item.id);
  expect(unused).toEqual([]);
});
