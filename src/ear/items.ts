/** O que se aprende a reconhecer e em que ordem. Módulo puro. */

import { findPattern, type Pattern } from '../theory/catalog';
import { parseFormula, type Interval } from '../theory/notes';

/** Cada formato tem domínio próprio: reconhecer subindo não garante reconhecer junto. */
export type Format = 'direcao' | 'asc' | 'desc' | 'harm' | 'triade' | 'invertida' | 'baixo-M' | 'baixo-m';

interface FormatInfo {
  /** Selo curto, para saber o que está sendo tocado. */
  name: string;
  question: string;
  /** As notas soam juntas. */
  together: boolean;
}

export const FORMATS: Record<Format, FormatInfo> = {
  direcao: { name: 'Direção', question: 'A segunda nota…', together: false },
  asc: { name: 'Ascendente', question: 'Que intervalo?', together: false },
  desc: { name: 'Descendente', question: 'Que intervalo?', together: false },
  harm: { name: 'Notas juntas', question: 'Que intervalo?', together: true },
  triade: { name: 'Tríade', question: 'Que acorde?', together: true },
  invertida: { name: 'Tríade, em qualquer inversão', question: 'Maior ou menor?', together: true },
  'baixo-M': { name: 'Tríade maior', question: 'Que nota está no baixo?', together: true },
  'baixo-m': { name: 'Tríade menor', question: 'Que nota está no baixo?', together: true },
};

interface IntervalInfo {
  id: string;
  name: string;
  interval: Interval;
}
const interval = (id: string, name: string, formula: string): IntervalInfo => ({
  id,
  name,
  interval: parseFormula(formula)[0]!,
});

/** Do menor ao maior: é também a ordem dos botões. */
export const INTERVALS: readonly IntervalInfo[] = [
  interval('2m', '2ª menor', 'b2'),
  interval('2M', '2ª maior', '2'),
  interval('3m', '3ª menor', 'b3'),
  interval('3M', '3ª maior', '3'),
  interval('4J', '4ª justa', '4'),
  interval('TT', 'Trítono', '#4'),
  interval('5J', '5ª justa', '5'),
  interval('6m', '6ª menor', 'b6'),
  interval('6M', '6ª maior', '6'),
  interval('7m', '7ª menor', 'b7'),
  interval('7M', '7ª maior', '7'),
  interval('8J', '8ª justa', '8'),
];
export const findInterval = (id: string): IntervalInfo => INTERVALS.find((item) => item.id === id)!;

const TRIADS: readonly { id: string; name: string }[] = [
  { id: 'M', name: 'Maior' },
  { id: 'm', name: 'Menor' },
  { id: 'dim', name: 'Diminuta' },
  { id: 'aug', name: 'Aumentada' },
];
export const triadPattern = (id: string): Pattern => findPattern(id)!;

const DIRECTIONS = [
  { id: 'sobe', name: 'Subiu' },
  { id: 'igual', name: 'Igual' },
  { id: 'desce', name: 'Desceu' },
];
/** `1`, `3` ou `5`: a nota do acorde que está no baixo. */
const BASSES = [
  { id: '1', name: 'Fundamental' },
  { id: '3', name: 'Terça' },
  { id: '5', name: 'Quinta' },
];

/** Todas as respostas que um formato pode ter, na ordem dos botões. */
const ANSWERS: Record<Format, readonly { id: string; name: string }[]> = {
  direcao: DIRECTIONS,
  asc: INTERVALS,
  desc: INTERVALS,
  harm: INTERVALS,
  triade: TRIADS,
  invertida: TRIADS,
  'baixo-M': BASSES,
  'baixo-m': BASSES,
};

export const keyOf = (format: Format, id: string): string => `${format}/${id}`;
export function parseKey(key: string): { format: Format; id: string } {
  const [format, id] = key.split('/') as [Format, string];
  return { format, id };
}
export const answerName = (format: Format, id: string): string =>
  ANSWERS[format].find((item) => item.id === id)?.name ?? id;

/** Frase da resposta certa, depois de um erro. */
export function verdict(format: Format, id: string): string {
  const name = answerName(format, id);
  if (format === 'direcao') return id === 'igual' ? 'Era igual' : name;
  return `Era ${name.charAt(0).toLowerCase()}${name.slice(1)}`;
}

/** `3ª menor, ascendente`. */
export function itemName(key: string): string {
  const { format, id } = parseKey(key);
  const name = answerName(format, id);
  if (format === 'direcao') return name;
  if (format === 'triade') return `Tríade ${name.toLowerCase()}`;
  if (format === 'invertida') return `Tríade ${name.toLowerCase()} invertida`;
  if (format === 'baixo-M' || format === 'baixo-m') return `${name} no baixo, tríade ${format === 'baixo-M' ? 'maior' : 'menor'}`;
  return `${name}, ${FORMATS[format].name.toLowerCase()}`;
}

export interface Step {
  id: string;
  level: 1 | 2 | 3 | 4;
  name: string;
  /** Sons novos. Vazio: mistura o que já foi visto nos formatos de `mix`. */
  items: readonly string[];
  mix?: readonly Format[];
  /** Em que prestar atenção. */
  tip: string;
}

export const LEVEL_NAMES: Record<Step['level'], string> = {
  1: 'Direção, 8ª, 5ª e 4ª',
  2: 'Terças e segundas',
  3: 'Sextas, sétimas e trítono',
  4: 'Tríades e inversões',
};

const keys = (format: Format, ids: string): string[] => ids.split(' ').map((id) => keyOf(format, id));

/** A ordem do treino. Cada passo abre quando os sons do anterior estão dominados. */
export const STEPS: readonly Step[] = [
  {
    id: 'direcao',
    level: 1,
    name: 'Subiu, desceu ou igual',
    items: keys('direcao', 'sobe igual desce'),
    tip: 'Cante as duas notas por dentro antes de responder.',
  },
  {
    id: '1-asc-a',
    level: 1,
    name: '5ª e 8ª subindo',
    items: keys('asc', '5J 8J'),
    tip: 'A 8ª soa como a mesma nota, mais aguda. A 5ª é a distância do power chord.',
  },
  {
    id: '1-asc-b',
    level: 1,
    name: '4ª subindo',
    items: keys('asc', '4J'),
    tip: 'A 4ª é a distância entre duas cordas vizinhas da guitarra, menos entre a 3ª e a 2ª. Ela pede para seguir.',
  },
  {
    id: '1-desc',
    level: 1,
    name: '4ª, 5ª e 8ª descendo',
    items: keys('desc', '4J 5J 8J'),
    tip: 'Compare a nota de chegada com a de partida: qual delas soa como repouso?',
  },
  {
    id: '1-harm',
    level: 1,
    name: '4ª, 5ª e 8ª juntas',
    items: keys('harm', '4J 5J 8J'),
    tip: 'A 8ª quase se funde em uma nota. A 5ª é aberta e estável. A 4ª é aberta, com mais tensão.',
  },
  {
    id: '2-asc-a',
    level: 2,
    name: 'Terças subindo',
    items: keys('asc', '3m 3M'),
    tip: 'São as duas primeiras notas do acorde: menor ou maior.',
  },
  {
    id: '2-asc-b',
    level: 2,
    name: 'Segundas subindo',
    items: keys('asc', '2m 2M'),
    tip: 'A 2ª menor é uma casa; a maior, duas.',
  },
  {
    id: '2-desc',
    level: 2,
    name: 'Terças e segundas descendo',
    items: keys('desc', '2m 2M 3m 3M'),
    tip: 'Primeiro decida se é vizinha (2ª) ou se salta (3ª). Depois, se é menor ou maior.',
  },
  {
    id: '2-harm',
    level: 2,
    name: 'Terças e segundas juntas',
    items: keys('harm', '2m 2M 3m 3M'),
    tip: 'As segundas raspam, e a menor raspa mais. As terças soam como um acorde.',
  },
  {
    id: '3-asc-a',
    level: 3,
    name: 'Sextas subindo',
    items: keys('asc', '6m 6M'),
    tip: 'Imagine a 5ª e veja quanto passa dela: uma casa ou duas.',
  },
  {
    id: '3-asc-b',
    level: 3,
    name: 'Trítono e sétimas subindo',
    items: keys('asc', 'TT 7m 7M'),
    tip: 'A 7ª maior fica uma casa antes da 8ª. O trítono fica entre a 4ª e a 5ª.',
  },
  {
    id: '3-desc',
    level: 3,
    name: 'Trítono, sextas e sétimas descendo',
    items: keys('desc', 'TT 6m 6M 7m 7M'),
    tip: 'Use a 5ª e a 8ª como referência e meça a diferença.',
  },
  {
    id: '3-harm',
    level: 3,
    name: 'Trítono, sextas e sétimas juntas',
    items: keys('harm', 'TT 6m 6M 7m 7M'),
    tip: 'As sextas são doces. As sétimas e o trítono têm tensão, e a 7ª maior é a mais áspera.',
  },
  {
    id: '3-misto',
    level: 3,
    name: 'Todos os intervalos misturados',
    items: [],
    mix: ['asc', 'desc', 'harm'],
    tip: 'O formato muda a cada pergunta. O selo acima da pergunta diz qual é.',
  },
  {
    id: '4-triades',
    level: 4,
    name: 'Tríade maior e menor',
    items: keys('triade', 'M m'),
    tip: 'Procure a terça: é ela que muda.',
  },
  {
    id: '4-dim',
    level: 4,
    name: 'Tríade diminuta',
    items: keys('triade', 'dim'),
    tip: 'Parece a menor, mais apertada: tem um trítono em vez da 5ª justa.',
  },
  {
    id: '4-aug',
    level: 4,
    name: 'Tríade aumentada',
    items: keys('triade', 'aug'),
    tip: 'Parece a maior, esticada: a 5ª sobe meio tom, e o acorde não repousa.',
  },
  {
    id: '4-invertidas',
    level: 4,
    name: 'Maior ou menor, invertidas',
    items: keys('invertida', 'M m'),
    tip: 'A nota do baixo muda, mas a cor do acorde continua a mesma.',
  },
  {
    id: '4-baixo-maior',
    level: 4,
    name: 'Inversões da tríade maior',
    items: keys('baixo-M', '1 3 5'),
    tip: 'Ache a fundamental, a nota de repouso, e veja se ela está embaixo, no meio ou em cima.',
  },
  {
    id: '4-baixo-menor',
    level: 4,
    name: 'Inversões da tríade menor',
    items: keys('baixo-m', '1 3 5'),
    tip: 'Ache a fundamental, a nota de repouso, e veja se ela está embaixo, no meio ou em cima.',
  },
];

export const findStep = (id: string): Step | undefined => STEPS.find((step) => step.id === id);
export const ALL_KEYS: readonly string[] = STEPS.flatMap((step) => step.items);
const STEP_OF = new Map(STEPS.flatMap((step) => step.items.map((key) => [key, step] as const)));
export const stepOf = (key: string): Step | undefined => STEP_OF.get(key);

/** Sons já apresentados até um passo, ele incluído. */
export const keysUntil = (step: Step): string[] =>
  STEPS.slice(0, STEPS.indexOf(step) + 1).flatMap((item) => item.items);

/** Botões de um formato: só o que já foi apresentado, na ordem de sempre. */
export const answersFor = (format: Format, step: Step): { id: string; name: string }[] => {
  const known = keysUntil(step);
  return ANSWERS[format].filter(({ id }) => known.includes(keyOf(format, id)));
};

/** Sons que o foco da guitarra usa: aparecem um pouco mais. */
const RELATED: Record<string, readonly string[]> = {
  'power-chords': ['5J', '8J'],
  'acordes-abertos': ['M', 'm', '3M', '3m'],
  'pent-maior': ['3M', '6M', '2M'],
  blues: ['TT', '3m', '7m'],
  'escala-maior': ['3M', '7M', '2M'],
  'maior-completa': ['3M', '7M', '4J'],
};
const PENTATONIC = ['3m', '4J', '7m'];
export const relatedTo = (unit: string | null): readonly string[] =>
  unit === null ? [] : (RELATED[unit] ?? (unit.startsWith('posicao') ? PENTATONIC : []));
