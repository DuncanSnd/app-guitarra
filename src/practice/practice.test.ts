import { describe, expect, test } from 'vitest';
import { backupName, createBackup, missing, readBackup } from '../data/backup';
import { merge, parseRecord, type PracticeRecord, type Rating } from '../data/records';
import { createSong, songSounds } from '../music/arrange';
import { findProgression } from '../music/progressions';
import { Scheduler } from '../music/scheduler';
import { findStyle } from '../music/styles';
import { countsAsPracticed, dayDate, dayNumber, weekOf, weekStart } from './calendar';
import { MINUTE_OPTIONS, REVIEW_DAYS, SESSION_TABLE } from './config';
import { EXERCISES, findExercise } from './exercises';
import { levelOf } from './level';
import { allLevels, buildSession, chooseFocus, diagnosisPlan, openUnits, unitExercises, validPlan, type SessionPlan } from './plan';
import { parsePreferences, parseProgress } from './prefs';
import { budgetFor, ExerciseBlock, fits, nextDiagnosisTempo, prepareSeconds, SongBlock, type Block } from './runner';
import { UNITS } from './units';

const DAY_MS = 86_400_000;
const START = new Date(2027, 0, 4, 20).getTime(); // segunda-feira à noite
let counter = 0;

const run = (exercise: string, bpm: number, rating: Rating, at = START): PracticeRecord => ({
  id: `r${counter++}`,
  type: 'execucao',
  at,
  session: 's',
  exercise,
  bpm,
  rating,
});
const time = (seconds: number, at: number): PracticeRecord => ({
  id: `t${counter++}`,
  type: 'tempo',
  at,
  session: 's',
  block: 'escala',
  item: 'e-menor-1',
  seconds,
});

/** Toca sempre na velocidade que o app pede. */
function play(id: string, ratings: readonly Rating[], records: PracticeRecord[] = [], at = START): PracticeRecord[] {
  const exercise = findExercise(id)!;
  return ratings.reduce((list, rating) => [...list, run(id, levelOf(exercise, list).bpm, rating, at)], records);
}
const master = (id: string, at = START): PracticeRecord[] => {
  const { target } = findExercise(id)!.bpm;
  return [0, 1, 2].map(() => run(id, target, 'limpa', at));
};

describe('progressão de velocidade', () => {
  const exercise = findExercise('e-menor-1')!; // 60 a 84

  test('três limpas seguidas sobem 4 BPM; "quase" interrompe a sequência', () => {
    expect(levelOf(exercise, []).bpm).toBe(60);
    expect(levelOf(exercise, play('e-menor-1', ['limpa', 'limpa'])).bpm).toBe(60);
    expect(levelOf(exercise, play('e-menor-1', ['limpa', 'limpa', 'limpa'])).bpm).toBe(64);
    expect(levelOf(exercise, play('e-menor-1', ['limpa', 'limpa', 'quase', 'limpa', 'limpa'])).bpm).toBe(60);
    expect(levelOf(exercise, play('e-menor-1', Array(6).fill('limpa'))).bpm).toBe(68);
  });

  test('duas falhas seguidas descem 10%', () => {
    expect(levelOf(exercise, play('e-menor-1', ['nao-saiu'])).bpm).toBe(60);
    expect(levelOf(exercise, play('e-menor-1', ['nao-saiu', 'nao-saiu'])).bpm).toBe(54);
    expect(levelOf(exercise, play('e-menor-1', ['nao-saiu', 'limpa', 'nao-saiu'])).bpm).toBe(60);
  });

  test('vale o BPM que foi tocado, mesmo escolhido à mão', () => {
    expect(levelOf(exercise, [run('e-menor-1', 72, 'limpa')])).toMatchObject({ bpm: 72, bestClean: 72 });
  });

  test('domina com três limpas no alvo, não passa dele e volta em revisão espaçada', () => {
    const until = play('e-menor-1', Array(21).fill('limpa'));
    expect(levelOf(exercise, until.slice(0, -1)).mastery).toBeNull();
    const today = dayNumber(START);
    expect(levelOf(exercise, until)).toMatchObject({ bpm: 84, mastery: { stage: 0, dueDay: today + 1 } });

    let records = until;
    let day = today;
    for (const [stage, wait] of REVIEW_DAYS.slice(1).entries()) {
      day = levelOf(exercise, records).mastery!.dueDay;
      records = play('e-menor-1', ['limpa', 'limpa'], records, START + (day - today) * DAY_MS);
      expect(levelOf(exercise, records).mastery).toMatchObject({ stage: stage + 1, dueDay: day + wait });
    }
    day = levelOf(exercise, records).mastery!.dueDay;
    records = play('e-menor-1', ['nao-saiu'], records, START + (day - today) * DAY_MS);
    expect(levelOf(exercise, records).mastery).toMatchObject({ stage: 0, dueDay: day + 1 });
  });

  test('o diagnóstico define o começo e nunca derruba quem já avançou', () => {
    const diagnosis = (pentatonica: number | null): PracticeRecord => ({
      id: `d${counter++}`,
      type: 'diagnostico',
      at: START,
      session: 'd',
      best: { palhetada: null, pentatonica, maior: null, acordes: null },
    });
    expect(levelOf(exercise, [diagnosis(92)])).toMatchObject({ bpm: 78, mastery: null });
    expect(levelOf(exercise, [diagnosis(null)]).bpm).toBe(60);
    expect(levelOf(exercise, [diagnosis(124)])).toMatchObject({ bpm: 84, mastery: { stage: 0 } });
    expect(levelOf(exercise, [run('e-menor-1', 80, 'quase'), diagnosis(76)]).bpm).toBe(80);
    // Em tercinas, a mesma quantidade de notas por minuto dá um BPM menor.
    expect(levelOf(findExercise('e-menor-1-grupos3')!, [diagnosis(108)]).bpm).toBe(61);
  });
});

describe('foco e sessão', () => {
  const session = (records: PracticeRecord[], minutes: (typeof MINUTE_OPTIONS)[number], now = START): SessionPlan => {
    const levels = allLevels(records);
    return buildSession({ id: 'x', minutes, unit: chooseFocus(levels).unit, records, levels, now });
  };

  test.each(MINUTE_OPTIONS)('a sessão de %i minutos soma o tempo pedido, com um só foco', (minutes) => {
    const plan = session([], minutes);
    expect(plan.items.reduce((sum, item) => sum + item.seconds, 0)).toBe(minutes * 60);
    expect(Object.values(SESSION_TABLE[minutes]).reduce((sum, item) => sum + item, 0)).toBe(minutes);
    const ear = plan.items.filter((item) => item.block === 'ouvido');
    expect(ear.map((item) => item.seconds / 60)).toEqual(minutes < 15 ? [] : [SESSION_TABLE[minutes].ouvido]);
    expect(validPlan(plan)).toBe(true);
    const unit = UNITS.find((item) => item.id === plan.unit)!;
    for (const item of plan.items) {
      if (item.block === 'escala' || item.block === 'tecnica') expect(unitExercises(unit)).toContain(item.exercise);
    }
    expect(plan.items[0]!.block).toBe('aquecimento');
  });

  test('começa pela posição 1, reveza o foco e só abre a fase 1 com a fase 0 dominada', () => {
    expect(chooseFocus(allLevels([])).unit.id).toBe('posicao-1');
    const first = play('e-menor-1', ['limpa']);
    expect(chooseFocus(allLevels(first)).unit.id).toBe('power-chords');
    const both = play('t-power', ['limpa'], first, START + DAY_MS);
    expect(chooseFocus(allLevels(both)).unit.id).toBe('posicao-1');

    const phase0 = UNITS.filter((unit) => unit.phase === 0).flatMap(unitExercises);
    const done = phase0.flatMap((id) => master(id));
    expect(openUnits(allLevels(done.slice(3))).every((unit) => unit.phase === 0)).toBe(true);
    expect(openUnits(allLevels(done)).map((unit) => unit.id)).toEqual(['posicao-2', 'posicao-3']);
  });

  test('com tudo dominado, ainda monta sessão', () => {
    const all = UNITS.flatMap(unitExercises).flatMap((id) => master(id));
    expect(openUnits(allLevels(all))).toEqual([]);
    expect(validPlan(session(all, 20))).toBe(true);
  });

  test('a revisão traz o que venceu; antes disso, o último exercício de fora da sessão', () => {
    const review = (plan: SessionPlan) => plan.items.find((item) => item.block === 'revisao')!.exercise;
    const mastered = master('t-palhetada');
    const recent = play('t-abertos-sol', ['limpa'], mastered, START + 1000);
    expect(review(session(recent, 10, START))).toBe('t-abertos-sol');
    expect(review(session(recent, 10, START + DAY_MS))).toBe('t-palhetada');
  });

  test('treino avulso de ouvido não muda a sessão de guitarra', () => {
    const only: PracticeRecord[] = [
      { id: 'o1', type: 'ouvido', at: START, session: 'o', step: 'direcao', item: 'direcao/sobe', answer: 'sobe', ms: 900 },
      { id: 'o2', type: 'tempo', at: START, session: 'o', block: 'ouvido', item: 'ouvido', seconds: 60 },
    ];
    expect(session(only, 15)).toEqual(session([], 15));
  });

  test('exercícios do bloco se alternam de um dia para o outro', () => {
    const scale = (records: PracticeRecord[]) => {
      const levels = allLevels(records);
      const plan = buildSession({ id: 'x', minutes: 10, unit: UNITS[0]!, records, levels, now: START });
      return plan.items.find((item) => item.block === 'escala')!.exercise;
    };
    expect(scale([])).toBe('e-menor-1');
    expect(scale(play('e-menor-1', ['limpa']))).toBe('e-menor-1-tonicas');
  });
});

describe('condução dos blocos', () => {
  /** Roda o bloco inteiro no relógio musical e devolve a duração real. */
  function duration(block: Block): number {
    const scheduler = new Scheduler(block.source, block.bpm, 0);
    let now = 0;
    while (scheduler.endTime === null && now < 4000) scheduler.collect(now, (now += 0.5));
    return scheduler.endTime!;
  }

  function blockFor(item: SessionPlan['items'][number], drift: number, bpm?: number): Block {
    const budget = budgetFor(item.seconds, drift);
    if (item.jam) {
      const progression = findProgression(item.jam.progressionId)!;
      const style = findStyle(progression.style)!;
      const song = createSong({ progression, pitch: progression.tonic, style, timbre: style.timbre, cycles: null });
      return new SongBlock({
        song,
        progression,
        bpm: item.jam.bpm ?? style.bpm,
        prepare: prepareSeconds(item.seconds, false),
        budget,
        sounds: songSounds(song),
      });
    }
    const exercise = findExercise(item.exercise!)!;
    const tempo = bpm ?? exercise.bpm.start;
    return new ExerciseBlock({
      exercise,
      prepare: prepareSeconds(item.seconds, true),
      bpm: () => tempo,
      next: (elapsed, seconds) => (fits(budget, elapsed, seconds) ? tempo : null),
    });
  }

  test.each(MINUTE_OPTIONS)('sessões de %i minutos duram isso, em todos os focos', (minutes) => {
    const levels = allLevels([]);
    for (const unit of UNITS) {
      const plan = buildSession({ id: 'x', minutes, unit, records: [], levels, now: START });
      let total = 0;
      let planned = 0;
      for (const item of plan.items) {
        if (item.block === 'ouvido') continue; // conduzido pelas respostas, não por compassos
        const block = blockFor(item, total - planned);
        const real = duration(block);
        expect(block.planned()).toBeCloseTo(real, 3);
        total += real;
        planned += item.seconds;
      }
      // O último bloco fecha uma volta inteira da música: daí a folga.
      expect(Math.abs(total - (minutes - SESSION_TABLE[minutes].ouvido) * 60), `${unit.id}: ${total.toFixed(0)} s`).toBeLessThanOrEqual(20);
    }
  });

  test('leitura, contagem, execução e pausa na ordem, e a nova velocidade entra na contagem', () => {
    const exercise = findExercise('t-palhetada')!; // 2 compassos
    let bpm = 60;
    const block = new ExerciseBlock({ exercise, prepare: 10, bpm: () => bpm, next: (_, __, runs) => (runs < 2 ? bpm : null) });
    const scheduler = new Scheduler(block.source, 60, 0);
    scheduler.collect(0, 21); // até o começo da execução
    bpm = 120;
    scheduler.collect(21, 200);
    const phases = Array.from({ length: 10 }, (_, bar) => block.moment({ bar, beat: 0 }));
    expect(phases.map((item) => item && `${item.phase} ${item.run} ${item.bpm}`)).toEqual([
      'preparar 0 60',
      'contagem 0 60',
      'tocar 0 60',
      'tocar 0 60',
      'pausa 0 60',
      'pausa 0 120',
      'tocar 1 120',
      'tocar 1 120',
      'pausa 1 120',
      'pausa 1 120',
    ]);
    expect(block.moment({ bar: 10, beat: 0 })).toBeNull();
    // 10 + 4 + 8 + 4 s em 60 BPM; depois, 6 compassos de 2 s.
    expect(scheduler.endTime).toBeCloseTo(10 + 16 + 10, 6);
    expect(block.elapsedAt({ bar: 6, beat: 2 })).toBeCloseTo(10 + 16 + 2 + 1, 6);
    expect(block.runBpm(0)).toBe(60);
    expect(block.runBpm(1)).toBe(120);
  });

  test('aquecimento repete sem pausa', () => {
    const exercise = findExercise('aq-cromatico')!;
    const block = new ExerciseBlock({ exercise, prepare: 0, bpm: () => 60, next: (_, __, runs) => (runs < 3 ? 60 : null) });
    expect(duration(block)).toBeCloseTo(4 + 3 * 12, 6);
  });

  test('diagnóstico: sobe enquanto sai limpo e para no erro ou sem resposta', () => {
    expect(nextDiagnosisTempo(60, [{ bpm: 60, clean: true }], 0)).toBe(76);
    expect(nextDiagnosisTempo(76, [{ bpm: 60, clean: true }, { bpm: 76, clean: false }], 0)).toBeNull();
    expect(nextDiagnosisTempo(60, [], 1)).toBe(60);
    expect(nextDiagnosisTempo(60, [], 2)).toBeNull();
    expect(nextDiagnosisTempo(140, [{ bpm: 140, clean: true }], 0)).toBeNull();
    expect(validPlan(diagnosisPlan('d'))).toBe(true);
  });
});

describe('dias', () => {
  test('semana de segunda a domingo, e o dia conta com 5 minutos', () => {
    const week = weekOf([time(200, START), time(110, START + 1000), time(60, START + DAY_MS)], START + DAY_MS);
    expect(week.map((day) => day.practiced)).toEqual([true, false, false, false, false, false, false]);
    expect(week[1]).toMatchObject({ seconds: 60, today: true });
    expect(dayDate(week[0]!.day).getDay()).toBe(1);
    const sunday = dayNumber(new Date(2027, 0, 10, 23, 59).getTime());
    expect(weekStart(sunday)).toBe(dayNumber(START));
    expect(countsAsPracticed(240)).toBe(false);
  });
});

describe('dados', () => {
  const sample = [...play('e-menor-1', ['limpa', 'quase']), time(60, START + 5)];

  test('exportar e importar devolve os mesmos registros; juntar não duplica', () => {
    const { records, skipped } = readBackup(createBackup(sample, START));
    expect(records).toEqual(sample);
    expect(skipped).toBe(0);
    expect(missing(sample, records)).toEqual([]);
    const other = play('t-power', ['limpa']);
    expect(missing(sample, [...records, ...other])).toEqual(other);
    expect(merge(sample, records)).toHaveLength(3);
    // A ordem de importação não muda o resultado.
    expect(merge(other, sample)).toEqual(merge(sample, other));
    expect(backupName(START)).toBe('guitarra-2027-01-04.json');
  });

  test('recusa arquivo estranho e pula só o registro que não entende', () => {
    expect(() => readBackup('{')).toThrow('não é um backup válido');
    expect(() => readBackup('{"records":[]}')).toThrow('não é um backup deste app');
    expect(() => readBackup('{"app":"app-guitarra","version":9,"records":[]}')).toThrow('versão mais nova');
    const text = JSON.stringify({ app: 'app-guitarra', version: 1, records: [sample[0], { type: 'outro' }, null] });
    expect(readBackup(text)).toEqual({ records: [sample[0]], skipped: 2 });
    expect(parseRecord({ ...sample[0], bpm: 'rápido' })).toBeNull();
  });

  test('preferências e sessão interrompida: valor inválido volta ao padrão', () => {
    expect(parsePreferences('{"minutes":7,"goal":99}')).toEqual({ minutes: 10, goal: 5, backupAt: null });
    const plan = diagnosisPlan('d');
    const day = dayNumber(START);
    expect(parseProgress(JSON.stringify({ plan, index: 2, day }), START)).toEqual({ plan, index: 2, day });
    expect(parseProgress(JSON.stringify({ plan, index: 2, day }), START + DAY_MS)).toBeNull();
    expect(parseProgress(JSON.stringify({ plan, index: 9, day }), START)).toBeNull();
    expect(parseProgress('{"plan":{"items":3}}', START)).toBeNull();
  });
});

test('nenhum exercício precisa de mais de metade do bloco mais curto em uma execução', () => {
  for (const exercise of EXERCISES.filter((item) => item.rated)) {
    const seconds = ((exercise.score.bars + 2) * 4 * 60) / exercise.bpm.start;
    expect(seconds, exercise.id).toBeLessThanOrEqual(60);
  }
});
