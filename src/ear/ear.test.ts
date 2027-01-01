import { describe, expect, test } from 'vitest';
import { renderNote, renderSound } from '../audio/instruments';
import { median } from '../audio/level';
import { PitchDetector } from '../audio/pitch';
import { seededRandom } from '../audio/testSignals';
import { parseRecord, type EarRecord, type PracticeRecord } from '../data/records';
import { dayNumber } from '../practice/calendar';
import { EAR } from '../practice/config';
import { UNITS } from '../practice/units';
import { ALL_KEYS, answersFor, findInterval, FORMATS, itemName, keysUntil, parseKey, relatedTo, STEPS, stepOf, findStep, type Step } from './items';
import { Placement } from './placement';
import { confusions, currentStep, earProgress, stepDone, stepStatus } from './progress';
import { createQuestion, EAR_TIMBRES, exampleOf, lastOnset, notesOf, notesText, pickItem, questionBar, type Question } from './question';

const DAY_MS = 86_400_000;
const START = new Date(2027, 0, 4, 20).getTime();
let counter = 0;
const reply = (item: string, answer: string | null, at = START, step = stepOf(item)!.id): EarRecord => ({
  id: `e${counter++}`,
  type: 'ouvido',
  at,
  session: 's',
  step,
  item,
  answer,
  ms: 1200,
});
const right = (item: string, at = START, step?: string): EarRecord => reply(item, parseKey(item).id, at, step);
const times = <T,>(count: number, make: (index: number) => T): T[] => Array.from({ length: count }, (_, index) => make(index));
const master = (step: Step, at = START): PracticeRecord[] =>
  (step.mix ? ['asc/5J'] : step.items).flatMap((key) => [
    ...times(EAR.window, () => right(key, at, step.id)),
    right(key, at + DAY_MS, step.id),
  ]);

describe('trilha', () => {
  test('cada som aparece em um só passo, e todo passo tem ao menos duas respostas possíveis', () => {
    expect(new Set(ALL_KEYS).size).toBe(ALL_KEYS.length);
    for (const step of STEPS) {
      const formats = new Set(step.mix ?? step.items.map((key) => parseKey(key).format));
      for (const format of formats) expect(answersFor(format, step).length, step.id).toBeGreaterThanOrEqual(2);
      for (const key of step.items) expect(itemName(key)).not.toContain('undefined');
    }
    expect(answersFor('asc', findStep('1-asc-b')!).map(({ name }) => name)).toEqual(['4ª justa', '5ª justa', '8ª justa']);
    expect(answersFor('harm', STEPS.at(-1)!)).toHaveLength(12);
    expect(answersFor('triade', findStep('4-dim')!).map(({ name }) => name)).toEqual(['Maior', 'Menor', 'Diminuta']);
  });

  test('os sons ligados ao foco da guitarra existem na trilha', () => {
    const ids = new Set(ALL_KEYS.map((key) => parseKey(key).id));
    for (const unit of UNITS) {
      expect(relatedTo(unit.id).length, unit.id).toBeGreaterThan(0);
      for (const id of relatedTo(unit.id)) expect(ids).toContain(id);
    }
  });
});

describe('sons', () => {
  test('todas as perguntas: distância certa, dentro da extensão, mudando timbre e nota de partida', () => {
    const random = seededRandom(11);
    let previous: Question | null = null;
    for (const key of ALL_KEYS) {
      const bases = new Set<number>();
      for (let i = 0; i < 60; i++) {
        const question: Question = createQuestion(key, previous, random);
        const notes = notesOf(question);
        const { format, id } = question;
        expect(Math.min(...notes)).toBeGreaterThanOrEqual(EAR.range.low);
        expect(Math.max(...notes)).toBeLessThanOrEqual(EAR.range.high);
        expect(question.timbre).not.toBe(previous?.timbre);
        expect(question.base).not.toBe(previous?.base);
        const distance = notes[1]! - notes[0]!;
        if (format === 'direcao') expect(Math.sign(distance)).toBe({ sobe: 1, igual: 0, desce: -1 }[id]);
        if (format === 'asc' || format === 'harm') expect(distance).toBe(findInterval(id).interval.semitones);
        if (format === 'desc') expect(distance).toBe(-findInterval(id).interval.semitones);
        const { events } = questionBar(question);
        expect(events.every(({ beat }) => beat === 0)).toBe(FORMATS[format].together);
        bases.add(question.base);
        previous = question;
      }
      expect(bases.size, key).toBeGreaterThan(5);
    }
  });

  test('tríades e inversões: notas do acorde, com a nota certa no baixo', () => {
    const shape = (key: string, bass = '1'): number[] => {
      const question = { ...createQuestion(key, null, seededRandom(3)), base: 60, bass };
      return notesOf(question);
    };
    expect(shape('triade/M')).toEqual([60, 64, 67]);
    expect(shape('triade/m')).toEqual([60, 63, 67]);
    expect(shape('triade/dim')).toEqual([60, 63, 66]);
    expect(shape('triade/aug')).toEqual([60, 64, 68]);
    expect(shape('invertida/m', '3')).toEqual([63, 67, 72]);
    expect(shape('baixo-M/3')).toEqual([64, 67, 72]);
    expect(shape('baixo-M/5')).toEqual([67, 72, 76]);
    expect(shape('baixo-m/1')).toEqual([60, 63, 67]);
  });

  test('a comparação mantém a primeira nota e o timbre, e só troca a resposta', () => {
    const question = createQuestion('asc/5J', null, seededRandom(5));
    const [mine, correct] = [questionBar(question, '4J'), questionBar(question)];
    const midi = (bar: typeof mine, index: number) => (bar.events[index]!.event.sound as { midi: number }).midi;
    expect(midi(mine, 0)).toBe(midi(correct, 0));
    expect(midi(correct, 1) - midi(mine, 1)).toBe(2);
    expect(lastOnset(question)).toBeGreaterThan(0);
  });

  test('o som produzido tem mesmo o intervalo pedido', () => {
    const rate = 44_100;
    const detector = new PitchDetector(rate);
    const pitchOf = (samples: Float32Array): number => {
      const found: number[] = [];
      for (let end = detector.windowSize + 3000; end <= rate * 0.5; end += 2000) {
        const pitch = detector.detect(samples.slice(end - detector.windowSize, end));
        if (pitch && pitch.clarity > 0.85) found.push(pitch.frequency);
      }
      expect(found.length).toBeGreaterThan(3);
      return median(found);
    };
    for (const timbre of EAR_TIMBRES) {
      for (const key of ['asc/2m', 'asc/3M', 'asc/TT', 'asc/5J', 'desc/6m', 'desc/8J']) {
        const question = { ...createQuestion(key, null, seededRandom(9)), timbre };
        const [first, second] = questionBar(question).events.map(({ event }) => pitchOf(renderSound(event.sound, rate)));
        const cents = 1200 * Math.log2(second! / first!);
        const { format, id } = parseKey(key);
        const wanted = findInterval(id).interval.semitones * (format === 'desc' ? -100 : 100);
        expect(Math.abs(cents - wanted), `${timbre} ${key}`).toBeLessThan(12);
      }
    }
    expect(renderNote('piano', 60, rate).length).toBeGreaterThan(rate); // a nota não acaba antes do fim da pergunta
  });

  test('grafia das notas na resposta', () => {
    const text = (key: string, base: number, id = parseKey(key).id, bass = '1') =>
      notesText({ ...createQuestion(key, null, seededRandom(1)), base, bass }, id, 'cifra');
    expect(text('asc/3m', 60)).toBe('C → Eb');
    expect(text('asc/3M', 62)).toBe('D → F#');
    expect(text('desc/2m', 65)).toBe('F → E');
    expect(text('desc/5J', 60)).toBe('C → F');
    expect(text('harm/8J', 57)).toBe('A e A');
    expect(text('triade/m', 60)).toBe('C Eb G');
    expect(text('baixo-M/3', 62)).toBe('F# A D');
    expect(text('direcao/sobe', 60)).toBe('');
  });
});

describe('domínio', () => {
  const state = (records: PracticeRecord[], key: string) => earProgress(records).items.get(key)!;

  test('pede 20 respostas com 85% de acerto, em dois dias', () => {
    const day1 = times(20, () => right('asc/5J'));
    expect(state(day1, 'asc/5J').mastery).toBeNull();
    expect(state([...day1, right('asc/5J', START + DAY_MS)], 'asc/5J').mastery).toMatchObject({ stage: 0, dueDay: dayNumber(START) + 2 });
    const withErrors = (errors: number) => [
      ...times(errors, () => reply('asc/5J', null)),
      ...times(19 - errors, () => right('asc/5J')),
      right('asc/5J', START + DAY_MS),
    ];
    expect(state(withErrors(3), 'asc/5J').mastery).not.toBeNull();
    expect(state(withErrors(4), 'asc/5J').mastery).toBeNull();
  });

  test('responder sempre a mesma coisa não domina nada', () => {
    const records = times(80, (index) => reply(index % 2 ? 'asc/5J' : 'asc/8J', '5J', START + (index > 40 ? DAY_MS : 0)));
    expect(state(records, 'asc/5J').mastery).toBeNull();
    expect(state(records, 'asc/8J').mastery).toBeNull();
  });

  test('cada formato tem domínio próprio, e o passo seguinte só abre com o anterior dominado', () => {
    const [first, second, third] = STEPS as [Step, Step, Step];
    expect(currentStep(earProgress([]))).toBe(first);
    expect(stepStatus(first, earProgress([]))).toBe('Ainda não começou.');
    const one = master(first);
    expect(currentStep(earProgress(one))).toBe(second);
    const two = [...one, ...master(second)];
    expect(currentStep(earProgress(two))).toBe(third);
    expect(state(two, 'desc/5J').mastery).toBeNull();
    const half = times(20, () => right('asc/5J')).concat(times(20, () => right('asc/8J')));
    expect(stepStatus(second, earProgress([...one, ...half]))).toBe('Falta confirmar em outro dia.');
  });

  test('a revisão avança com acerto no dia e volta ao começo com erro', () => {
    const base = master(STEPS[1]!);
    const due = state(base, 'asc/5J').mastery!.dueDay;
    const at = START + (due - dayNumber(START)) * DAY_MS;
    expect(state([...base, right('asc/5J', at)], 'asc/5J').mastery).toEqual({ stage: 1, dueDay: due + 3 });
    expect(state([...base, reply('asc/5J', '8J', at)], 'asc/5J').mastery).toEqual({ stage: 0, dueDay: due + 1 });
  });

  test('trocas mais comuns', () => {
    const records = [...times(4, () => reply('desc/6m', '5J')), ...times(2, () => reply('asc/3m', '3M')), ...times(9, () => reply('asc/3m', null))];
    expect(confusions(records)).toEqual([{ format: 'desc', right: '6m', wrong: '5J', count: 4 }]);
  });

  test('registros do ouvido: idas e vindas do backup', () => {
    expect(parseRecord(JSON.parse(JSON.stringify(right('asc/5J'))))).toMatchObject({ type: 'ouvido', item: 'asc/5J', ms: 1200 });
    expect(parseRecord({ ...right('asc/5J'), answer: 5 })).toBeNull();
    expect(parseRecord({ id: 'n', at: 1, session: 's', type: 'nivelamento', passed: ['direcao', 3] })).toMatchObject({ passed: ['direcao'] });
    // Som desconhecido, de outra versão: não quebra nem conta.
    expect(currentStep(earProgress([reply('modo/dorico', 'dorico', START, 'x')]))).toBe(STEPS[0]);
  });
});

describe('escolha das perguntas', () => {
  const today = dayNumber(START);
  const before = (step: Step): PracticeRecord[] =>
    STEPS.slice(0, STEPS.indexOf(step)).flatMap((item) => master(item, START - 2 * DAY_MS));
  const draw = (step: Step | null, records: PracticeRecord[], count: number, related: string[] = []): string[] => {
    const progress = earProgress(records);
    const random = seededRandom(21);
    const history: string[] = [];
    while (history.length < count) history.push(pickItem({ step, progress, today, history, retries: [], related, random }));
    return history;
  };

  test('predomina o som novo, só entra o que já foi apresentado, e nada se repete três vezes', () => {
    for (const step of STEPS) {
      const drawn = draw(step, before(step), 400);
      const known = keysUntil(step);
      for (const [index, key] of drawn.entries()) {
        expect(known).toContain(key);
        expect(key === drawn[index - 1] && key === drawn[index - 2]).toBe(false);
      }
      if (!step.mix) expect(drawn.filter((key) => step.items.includes(key)).length / 400, step.id).toBeGreaterThan(0.35);
    }
  });

  test('o que se erra mais vem mais vezes', () => {
    const step = findStep('2-desc')!;
    const records = [...before(step), ...times(10, () => reply('desc/2m', '2M')), ...times(10, () => right('desc/3M'))];
    const drawn = draw(step, records, 600);
    const count = (key: string): number => drawn.filter((item) => item === key).length;
    expect(count('desc/2m')).toBeGreaterThan(1.5 * count('desc/3M'));
  });

  test('o erro volta pouco depois, mas não em seguida', () => {
    const progress = earProgress(before(STEPS[1]!));
    const ask = (history: string[]) =>
      pickItem({ step: STEPS[1]!, progress, today, history, retries: [{ key: 'asc/8J', at: 3 }], related: [], random: () => 0.4 });
    expect(ask(['asc/8J'])).toBe('asc/5J');
    expect(ask(['asc/8J', 'asc/5J', 'asc/5J'])).toBe('asc/8J');
  });

  test('com tudo dominado, o treino vira revisão', () => {
    const all = STEPS.flatMap((step) => master(step));
    expect(currentStep(earProgress(all))).toBeNull();
    expect(new Set(draw(null, all, 800)).size).toBe(ALL_KEYS.length);
  });
});

describe('nivelamento', () => {
  const run = (knows: (key: string) => boolean): { passed: string[]; questions: number } => {
    const placement = new Placement(seededRandom(17));
    let questions = 0;
    while (!placement.finished && questions < 500) {
      questions++;
      placement.answer(knows(placement.key));
    }
    return { passed: placement.passed, questions };
  };

  test('quem sabe tudo pula tudo em 48 perguntas; quem não sabe começa do começo', () => {
    expect(run(() => true)).toEqual({ passed: STEPS.map((step) => step.id), questions: 48 });
    const none = run(() => false);
    expect(none.passed).toEqual([]);
    expect(none.questions).toBeLessThanOrEqual(4);
  });

  test('para no primeiro passo que falta', () => {
    const { passed } = run((key) => STEPS.indexOf(stepOf(key)!) < STEPS.indexOf(findStep('2-desc')!));
    expect(passed).toEqual(STEPS.slice(0, STEPS.indexOf(findStep('2-desc')!)).map((step) => step.id));
  });

  test('os passos pulados voltam em revisão, em dias espalhados', () => {
    const passed = STEPS.slice(0, 9).map((step) => step.id);
    const progress = earProgress([{ id: 'n', type: 'nivelamento', at: START, session: 's', passed }]);
    expect(currentStep(progress)!.id).toBe('3-asc-a');
    expect(STEPS.slice(0, 9).every((step) => stepDone(step, progress))).toBe(true);
    const due = STEPS.slice(0, 9).flatMap((step) => step.items.map((key) => progress.items.get(key)!.mastery!.dueDay));
    expect(new Set(due).size).toBeGreaterThan(4);
  });
});

test('ritmo: com 95% de acerto e 3 minutos por dia, a trilha acaba em um tempo razoável', () => {
  const random = seededRandom(5);
  let records: PracticeRecord[] = [];
  let day = 0;
  const reached: string[] = [];
  for (; day < 200; day++) {
    const at = START + day * DAY_MS;
    const history: string[] = [];
    for (let i = 0; i < 25; i++) {
      const progress = earProgress(records);
      const step = currentStep(progress);
      if (!step) break;
      if (reached.at(-1) !== step.id) reached.push(step.id);
      const key = pickItem({ step, progress, today: dayNumber(at), history, retries: [], related: [], random });
      history.push(key);
      records = [...records, random() < 0.95 ? right(key, at, step.id) : reply(key, null, at, step.id)];
    }
    if (!currentStep(earProgress(records))) break;
  }
  expect(reached).toEqual(STEPS.map((step) => step.id));
  expect(day).toBeLessThan(120);
});

test('o exemplo de cada som cabe na extensão', () => {
  for (const key of ALL_KEYS) {
    const notes = notesOf(exampleOf(key));
    expect(Math.min(...notes), key).toBeGreaterThanOrEqual(EAR.range.low);
    expect(Math.max(...notes), key).toBeLessThanOrEqual(EAR.range.high + 4);
  }
});
