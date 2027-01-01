/** Escolhe a pergunta e transforma cada resposta em notas. Módulo puro: o acaso vem de fora. */

import type { BandEvent, Sound, TimbreId } from '../music/events';
import type { BarPlan } from '../music/scheduler';
import { EAR } from '../practice/config';
import { chooseRoot, mod, noteName, transpose, type Note, type NoteNaming } from '../theory/notes';
import { findInterval, FORMATS, keysUntil, parseKey, triadPattern, type Format, type Step } from './items';
import type { EarProgress, ItemState } from './progress';

export type Random = () => number;
const pickFrom = <T,>(list: readonly T[], random: Random): T => list[Math.floor(random() * list.length)]!;
const between = (low: number, high: number, random: Random): number => low + Math.floor(random() * (high - low + 1));

const errorRate = ({ recent }: ItemState): number =>
  recent.length === 0 ? 0.5 : recent.filter((correct) => !correct).length / recent.length;

interface PickRequest {
  /** `null` quando tudo está dominado: só revisão. */
  step: Step | null;
  progress: EarProgress;
  today: number;
  /** Sons das perguntas anteriores, do mais antigo ao mais novo. */
  history: readonly string[];
  /** Sons errados, com a pergunta a partir da qual devem voltar. */
  retries: readonly { key: string; at: number }[];
  related: readonly string[];
  random: Random;
}

/** O passo atual predomina; o que se erra mais vem mais vezes; o que venceu aparece para revisão. */
export function pickItem({ step, progress, today, history, retries, related, random }: PickRequest): string {
  const last = history.at(-1);
  const repeated = history.length >= 2 && history.at(-2) === last;
  const allowed = (key: string): boolean => !(repeated && key === last);

  const retry = retries.find(({ key, at }) => at <= history.length && allowed(key));
  if (retry) return retry.key;

  const weights = new Map<string, number>();
  const reviews = new Map<string, number>();
  const formats: readonly Format[] = step?.mix ?? step?.items.map((key) => parseKey(key).format) ?? [];
  for (const [key, state] of progress.items) {
    if (!allowed(key)) continue;
    const { format, id } = parseKey(key);
    const known = step === null || keysUntil(step).includes(key);
    if (!known) continue;
    const boost = (1 + 3 * errorRate(state)) * (related.includes(id) ? EAR.relatedWeight : 1);
    if (step === null) weights.set(key, boost * (state.mastery && state.mastery.dueDay <= today ? 3 : 1));
    else if (step.items.includes(key)) weights.set(key, boost * (state.mastery ? 1 : 3));
    else if (formats.includes(format)) weights.set(key, boost);
    else if (state.mastery && state.mastery.dueDay <= today) reviews.set(key, boost);
  }
  const sum = (map: Map<string, number>): number => [...map.values()].reduce((total, weight) => total + weight, 0);
  const from = reviews.size > 0 && (weights.size === 0 || random() < EAR.reviewShare) ? reviews : weights;
  let target = random() * sum(from);
  for (const [key, weight] of from) {
    target -= weight;
    if (target < 0) return key;
  }
  return [...from.keys()].at(-1)!;
}

/** Timbres variados, para reconhecer a relação e não o som decorado. */
export const EAR_TIMBRES: readonly TimbreId[] = ['piano', 'violao', 'guitarra', 'eletrico'];

export interface Question {
  key: string;
  format: Format;
  /** Resposta certa. */
  id: string;
  timbre: TimbreId;
  /** Primeira nota; na tríade, a fundamental, na oitava em que o acorde é montado. */
  base: number;
  /** Só na direção: distância entre as notas. */
  distance: number;
  /** Só na tríade invertida: nota no baixo. */
  bass: string;
}

/** Notas da pergunta com uma resposta qualquer no lugar da certa: serve também à comparação. */
export function notesOf(question: Question, id: string = question.id): number[] {
  const { format, base, distance, bass } = question;
  switch (format) {
    case 'direcao':
      return [base, base + { sobe: distance, igual: 0, desce: -distance }[id as 'sobe']];
    case 'asc':
    case 'harm':
      return [base, base + findInterval(id).interval.semitones];
    case 'desc':
      return [base, base - findInterval(id).interval.semitones];
    case 'triade':
      return invert(base, id, '1');
    case 'invertida':
      return invert(base, id, bass);
    case 'baixo-M':
      return invert(base, 'M', id);
    case 'baixo-m':
      return invert(base, 'm', id);
  }
}

/** Posição fechada, com a nota pedida no baixo. */
function invert(root: number, quality: string, bass: string): number[] {
  const tones = triadPattern(quality).formula.map(({ semitones }) => root + semitones);
  const turns = ['1', '3', '5'].indexOf(bass);
  return [...tones.slice(turns), ...tones.slice(0, turns).map((midi) => midi + 12)];
}

export function createQuestion(key: string, previous: Question | null, random: Random): Question {
  const { format, id } = parseKey(key);
  const draft: Question = {
    key,
    format,
    id,
    timbre: pickFrom(EAR_TIMBRES.filter((timbre) => timbre !== previous?.timbre), random),
    base: 0,
    distance: between(1, 12, random),
    bass: pickFrom(['1', '3', '5'], random),
  };
  const notes = notesOf(draft);
  const low = EAR.range.low - Math.min(...notes);
  const high = EAR.range.high - Math.max(...notes);
  let base = between(low, high, random);
  // Mesma nota de partida da anterior daria uma referência fácil.
  if (previous && base === previous.base) base = base < high ? base + 1 : low;
  return { ...draft, base };
}

const SPREAD = 0.8;
const RING = 1.9;
const TAIL = 0.5;
/** Bem acima do normal da banda: aqui a nota soa sozinha. */
const VELOCITY = 1.6;

/** Um compasso em 60 BPM: cada tempo é um segundo. */
function sounding(timbre: TimbreId, notes: readonly number[], together: boolean): BarPlan<BandEvent> {
  const last = together ? 0 : (notes.length - 1) * SPREAD;
  return {
    beats: last + RING + TAIL,
    events: notes.map((midi, index) => ({
      beat: together ? 0 : index * SPREAD,
      event: {
        track: 'harmonia',
        sound: { timbre, midi },
        velocity: together ? VELOCITY / Math.sqrt(notes.length) : VELOCITY,
        beats: together || index === notes.length - 1 ? RING : SPREAD,
      },
    })),
  };
}

export const questionBar = (question: Question, id?: string, together = FORMATS[question.format].together) =>
  sounding(question.timbre, notesOf(question, id), together);
/** Instante da última nota: a partir dele se conta o tempo de resposta. */
export const lastOnset = (question: Question): number => questionBar(question).events.at(-1)!.beat;
export const soundsIn = (bars: readonly BarPlan<BandEvent>[]): Sound[] => bars.flatMap((bar) => bar.events.map(({ event }) => event.sound));

/** As notas com a grafia do intervalo ou do acorde: `C → Eb`, `C Eb G`. */
export function notesText(question: Question, id: string, naming: NoteNaming): string {
  const { format, base } = question;
  const name = (note: Note): string => noteName(note, naming);
  if (format === 'direcao') return '';
  if (format === 'asc' || format === 'desc' || format === 'harm') {
    const { interval } = findInterval(id);
    const low = format === 'desc' ? base - interval.semitones : base;
    const root = chooseRoot(mod(low, 12), [interval]);
    const pair = [name(root), name(transpose(root, interval))];
    return format === 'desc' ? pair.reverse().join(' → ') : pair.join(format === 'harm' ? ' e ' : ' → ');
  }
  const quality = format === 'baixo-M' ? 'M' : format === 'baixo-m' ? 'm' : id;
  const { formula } = triadPattern(quality);
  const root = chooseRoot(mod(base, 12), formula);
  const turns = format === 'triade' ? 0 : ['1', '3', '5'].indexOf(format === 'invertida' ? question.bass : id);
  const tones = formula.map((interval) => name(transpose(root, interval)));
  return [...tones.slice(turns), ...tones.slice(0, turns)].join(' ');
}

/** Para conhecer um som antes do treino: sempre a partir do mesmo lugar. */
export const exampleOf = (key: string): Question => {
  const { format, id } = parseKey(key);
  const draft: Question = { key, format, id, timbre: 'piano', base: 0, distance: 4, bass: '3' };
  return { ...draft, base: format === 'desc' ? 69 : 57 };
};

