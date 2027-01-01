/** Escolhe o foco do dia e monta a sessão. Módulo puro. */

import type { PracticeRecord } from '../data/records';
import { dayNumber } from './calendar';
import {
  OPEN_UNITS,
  SESSION_TABLE,
  SPLIT_MINUTES,
  type BlockKind,
  type Minutes,
} from './config';
import { EXERCISES, findExercise, type Exercise } from './exercises';
import { levelOf, type Level } from './level';
import { UNITS, type Jam, type Unit } from './units';

export interface PlanItem {
  block: BlockKind | 'diagnostico';
  seconds: number;
  /** Um dos dois é `null`; no bloco de ouvido, os dois. */
  exercise: string | null;
  jam: Jam | null;
}

export interface SessionPlan {
  id: string;
  kind: 'sessao' | 'diagnostico' | 'avulso';
  unit: string | null;
  items: PlanItem[];
}

export type Levels = ReadonlyMap<string, Level>;

export const allLevels = (records: readonly PracticeRecord[]): Levels =>
  new Map(EXERCISES.map((exercise) => [exercise.id, levelOf(exercise, records)]));

export const unitExercises = (unit: Unit): string[] => [...unit.scales, ...unit.techniques];
const masteredIn = (unit: Unit, levels: Levels): number =>
  unitExercises(unit).filter((id) => levels.get(id)!.mastery).length;
export const unitDone = (unit: Unit, levels: Levels): boolean => masteredIn(unit, levels) === unitExercises(unit).length;

/** A fase 1 só abre com a fase 0 dominada. Dentro da fase, algumas unidades por vez. */
export function openUnits(levels: Levels): Unit[] {
  const pending = UNITS.filter((unit) => !unitDone(unit, levels));
  return pending.filter((unit) => unit.phase === pending[0]!.phase).slice(0, OPEN_UNITS);
}

const lastPracticed = (ids: readonly string[], levels: Levels): number =>
  Math.max(...ids.map((id) => levels.get(id)!.lastAt ?? 0));

export interface Focus {
  unit: Unit;
  reason: string;
}

export function chooseFocus(levels: Levels): Focus {
  const open = openUnits(levels);
  const candidates = open.length > 0 ? open : UNITS;
  const unit = candidates.reduce((best, next) =>
    lastPracticed(unitExercises(next), levels) < lastPracticed(unitExercises(best), levels) ? next : best,
  );
  return { unit, reason: focusReason(unit, levels, open) };
}

export function focusReason(unit: Unit, levels: Levels, open = openUnits(levels)): string {
  const total = unitExercises(unit).length;
  const mastered = masteredIn(unit, levels);
  if (open.length === 0) return 'Tudo dominado até aqui: é o foco que você não pratica há mais tempo.';
  if (mastered === total) return 'Você já dominou este foco. Serve como revisão.';
  if (!open.includes(unit)) return 'Este foco está adiante no currículo.';
  if (lastPracticed(unitExercises(unit), levels) === 0) {
    return unit === UNITS[0] ? 'É o começo do currículo.' : 'Foco novo, para alternar com o anterior.';
  }
  return `Você dominou ${mastered} de ${total} exercícios deste foco.`;
}

/** Os que faltam dominar, começando pelo que não aparece há mais tempo. */
function pick(ids: readonly string[], count: number, levels: Levels): string[] {
  const age = (id: string): number => levels.get(id)!.lastAt ?? 0;
  const pending = ids.filter((id) => !levels.get(id)!.mastery);
  const done = ids.filter((id) => levels.get(id)!.mastery);
  const order = [...pending.sort((a, b) => age(a) - age(b)), ...done.sort((a, b) => age(a) - age(b))];
  return order.slice(0, count);
}

/** Revisão: o que venceu; senão, o que foi praticado por último fora desta sessão. */
function pickReview(used: readonly string[], levels: Levels, today: number): string {
  const others = EXERCISES.filter((item) => item.rated && item.block !== 'diagnostico' && !used.includes(item.id));
  const due = others
    .filter((item) => (levels.get(item.id)!.mastery?.dueDay ?? Infinity) <= today)
    .sort((a, b) => levels.get(a.id)!.mastery!.dueDay - levels.get(b.id)!.mastery!.dueDay);
  if (due[0]) return due[0].id;
  const recent = others
    .filter((item) => levels.get(item.id)!.lastAt !== null)
    .sort((a, b) => levels.get(b.id)!.lastAt! - levels.get(a.id)!.lastAt!);
  return recent[0]?.id ?? used[0]!;
}

const isEar = (record: PracticeRecord): boolean =>
  record.type === 'ouvido' || record.type === 'nivelamento' || (record.type === 'tempo' && record.block === 'ouvido');

interface PlanRequest {
  id: string;
  minutes: Minutes;
  unit: Unit;
  records: readonly PracticeRecord[];
  levels: Levels;
  now: number;
}

export function buildSession({ id, minutes, unit, records, levels, now }: PlanRequest): SessionPlan {
  const table = SESSION_TABLE[minutes];
  // Só sessões com guitarra: o treino avulso de ouvido não muda o revezamento.
  const turn = new Set(records.filter((record) => !isEar(record)).map((record) => record.session)).size;
  const split = (block: BlockKind): number => (table[block] >= SPLIT_MINUTES ? 2 : 1);
  const exercises = (block: BlockKind, ids: readonly string[]): PlanItem[] =>
    table[block] === 0
      ? []
      : ids.map((exercise) => ({ block, seconds: (table[block] * 60) / ids.length, exercise, jam: null }));

  const scales = pick(unit.scales, split('escala'), levels);
  const techniques = pick(unit.techniques, split('tecnica'), levels);
  const jams = table.backing >= SPLIT_MINUTES * 1.5 ? unit.jams : [unit.jams[turn % unit.jams.length]!];
  const review = pickReview([...scales, ...techniques], levels, dayNumber(now));

  return {
    id,
    kind: 'sessao',
    unit: unit.id,
    items: [
      ...exercises('aquecimento', [unit.warmups[turn % unit.warmups.length]!]),
      ...exercises('escala', scales),
      ...exercises('tecnica', techniques),
      ...jams.map((jam) => ({ block: 'backing' as const, seconds: (table.backing * 60) / jams.length, exercise: null, jam })),
      ...(table.ouvido > 0 ? [{ block: 'ouvido' as const, seconds: table.ouvido * 60, exercise: null, jam: null }] : []),
      ...exercises('revisao', [review]),
    ],
  };
}

const DIAGNOSIS_EXERCISES = ['d-palhetada', 'd-pentatonica', 'd-maior', 'd-acordes'];

export const diagnosisPlan = (id: string): SessionPlan => ({
  id,
  kind: 'diagnostico',
  unit: null,
  items: DIAGNOSIS_EXERCISES.map((exercise) => ({ block: 'diagnostico', seconds: 75, exercise, jam: null })),
});

export const singlePlan = (id: string, exercise: Exercise, minutes: number): SessionPlan => ({
  id,
  kind: 'avulso',
  unit: null,
  items: [
    {
      block: exercise.block === 'diagnostico' ? 'escala' : exercise.block,
      seconds: minutes * 60,
      exercise: exercise.id,
      jam: null,
    },
  ],
});

/** Confere um plano guardado: exercícios podem mudar entre versões do app. */
export function validPlan(plan: SessionPlan): boolean {
  return plan.items.length > 0 && plan.items.every((item) => item.block === 'ouvido' || item.jam !== null || (item.exercise !== null && findExercise(item.exercise) !== undefined));
}
