/** Domínio de cada som, recalculado a partir dos registros. Módulo puro. */

import type { EarRecord, PracticeRecord } from '../data/records';
import { dayNumber } from '../practice/calendar';
import { EAR, REVIEW_DAYS } from '../practice/config';
import { ALL_KEYS, findStep, keyOf, parseKey, STEPS, type Format, type Step } from './items';

interface EarMastery {
  /** Índice em `REVIEW_DAYS`. */
  stage: number;
  dueDay: number;
}

export interface ItemState {
  /** Últimas respostas que envolvem o som: as dele e as em que ele foi escolhido por engano. */
  recent: boolean[];
  /** Perguntas sobre ele. */
  asked: number;
  right: number;
  days: number;
  lastDay: number | null;
  /** Soma e quantidade dos tempos das respostas certas. */
  time: number;
  timed: number;
  mastery: EarMastery | null;
}

export interface EarProgress {
  items: ReadonlyMap<string, ItemState>;
  /** Passos sem sons novos, por identificador. */
  mixes: ReadonlyMap<string, ItemState>;
  passed: ReadonlySet<string>;
}

const emptyState = (): ItemState => ({
  recent: [],
  asked: 0,
  right: 0,
  days: 0,
  lastDay: null,
  time: 0,
  timed: 0,
  mastery: null,
});

const passes = (recent: readonly boolean[]): boolean =>
  recent.length >= EAR.window && recent.filter(Boolean).length >= EAR.window * EAR.accuracy - 1e-9;

function push(state: ItemState, correct: boolean): void {
  state.recent = [...state.recent, correct].slice(-EAR.window);
}

function answer(state: ItemState, correct: boolean, { at, ms }: EarRecord): void {
  const day = dayNumber(at);
  state.asked++;
  if (state.lastDay !== day) state.days++;
  state.lastDay = day;
  if (correct) {
    state.right++;
    if (ms !== null) {
      state.time += ms;
      state.timed++;
    }
  }
  push(state, correct);
  if (state.mastery) {
    // Só a primeira resposta do dia da revisão conta; depois dela, a próxima data já mudou.
    if (day >= state.mastery.dueDay) {
      const stage = correct ? Math.min(state.mastery.stage + 1, REVIEW_DAYS.length - 1) : 0;
      state.mastery = { stage, dueDay: day + REVIEW_DAYS[stage]! };
    }
  } else if (passes(state.recent) && state.days >= EAR.days) {
    state.mastery = { stage: 0, dueDay: day + REVIEW_DAYS[0] };
  }
}

export function earProgress(records: readonly PracticeRecord[]): EarProgress {
  const items = new Map(ALL_KEYS.map((key) => [key, emptyState()]));
  const mixes = new Map(STEPS.filter((step) => step.mix).map((step) => [step.id, emptyState()]));
  const passed = new Set<string>();
  for (const record of records) {
    if (record.type === 'nivelamento') {
      const day = dayNumber(record.at);
      for (const id of record.passed) {
        passed.add(id);
        // Datas espalhadas, para a revisão não vir toda no mesmo dia.
        findStep(id)?.items.forEach((key, index) => {
          const state = items.get(key)!;
          state.mastery ??= { stage: 1, dueDay: day + REVIEW_DAYS[1] + ((STEPS.findIndex((step) => step.id === id) + index) % 7) };
        });
      }
    }
    if (record.type !== 'ouvido') continue;
    const state = items.get(record.item);
    if (!state) continue; // som de outra versão do app
    const { format, id } = parseKey(record.item);
    const correct = record.answer === id;
    answer(state, correct, record);
    // Responder "5ª" a tudo não pode dominar a 5ª: o engano também pesa contra ela.
    if (!correct && record.answer !== null) {
      const chosen = items.get(keyOf(format, record.answer));
      if (chosen) push(chosen, false);
    }
    const mix = mixes.get(record.step);
    if (mix && findStep(record.step)!.mix!.includes(format)) answer(mix, correct, record);
  }
  return { items, mixes, passed };
}

export const stepDone = (step: Step, { items, mixes, passed }: EarProgress): boolean =>
  passed.has(step.id) ||
  (step.mix ? mixes.get(step.id)!.mastery !== null : step.items.every((key) => items.get(key)!.mastery !== null));

/** O primeiro que falta; `null` quando tudo está dominado. */
export const currentStep = (progress: EarProgress): Step | null =>
  STEPS.find((step) => !stepDone(step, progress)) ?? null;

/** O que falta para abrir o próximo passo, em uma frase. */
export function stepStatus(step: Step, { items, mixes }: EarProgress): string {
  const states = step.mix ? [mixes.get(step.id)!] : step.items.map((key) => items.get(key)!);
  const pending = states.filter((state) => !state.mastery);
  if (pending.length === 0) return 'Dominado.';
  if (states.every((state) => state.asked === 0)) return 'Ainda não começou.';
  if (pending.every((state) => passes(state.recent))) return 'Falta confirmar em outro dia.';
  const needed = pending.reduce((most, state) => Math.max(most, EAR.window - state.recent.length), 0);
  return needed > 0
    ? `Cada som precisa de ${EAR.window} respostas; faltam até ${needed}.`
    : `Falta chegar a ${Math.round(EAR.accuracy * 100)}% de acerto nas últimas ${EAR.window}.`;
}

export interface Confusion {
  format: Format;
  right: string;
  wrong: string;
  count: number;
}

const CONFUSION_RECORDS = 200;
const CONFUSION_MINIMUM = 3;

/** Trocas mais frequentes nas respostas recentes. */
export function confusions(records: readonly PracticeRecord[], limit = 3): Confusion[] {
  const pairs = new Map<string, Confusion>();
  const recent = records.filter((record) => record.type === 'ouvido').slice(-CONFUSION_RECORDS);
  for (const { item, answer: wrong } of recent) {
    const { format, id: right } = parseKey(item);
    if (wrong === null || wrong === right || !ALL_KEYS.includes(item)) continue;
    const key = `${item}>${wrong}`;
    const pair = pairs.get(key) ?? { format, right, wrong, count: 0 };
    pair.count++;
    pairs.set(key, pair);
  }
  return [...pairs.values()]
    .filter((pair) => pair.count >= CONFUSION_MINIMUM)
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}
