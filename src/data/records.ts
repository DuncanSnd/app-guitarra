/**
 * Registros da prática. Nunca mudam depois de salvos: tudo o que a tela mostra é recalculado a
 * partir deles. Por isso, juntar dois aparelhos é só unir as listas. Módulo puro.
 */

import type { BlockKind } from '../practice/config';
import { SKILLS, type Skill } from '../practice/exercises';

export const RATINGS = ['limpa', 'quase', 'nao-saiu'] as const;
export type Rating = (typeof RATINGS)[number];

interface Base {
  id: string;
  /** Milissegundos desde 1970. */
  at: number;
  session: string;
}

/** Uma execução avaliada por quem tocou. */
export interface RunRecord extends Base {
  type: 'execucao';
  exercise: string;
  bpm: number;
  rating: Rating;
}

/** Tempo praticado, gravado aos poucos. */
export interface TimeRecord extends Base {
  type: 'tempo';
  block: BlockKind | 'diagnostico';
  /** Exercício ou progressão. */
  item: string;
  seconds: number;
}

/** Maior BPM limpo de cada habilidade; `null` quando não foi avaliada. */
export interface DiagnosisRecord extends Base {
  type: 'diagnostico';
  best: Record<Skill, number | null>;
}

/** Nota de 1 a 5 para o bloco com a banda. */
export interface JamRecord extends Base {
  type: 'autoavaliacao';
  item: string;
  score: number;
}

export type PracticeRecord = RunRecord | TimeRecord | DiagnosisRecord | JamRecord;
export type NewRecord = PracticeRecord extends infer R ? (R extends PracticeRecord ? Omit<R, 'id' | 'at'> : never) : never;

const BLOCKS: readonly string[] = ['aquecimento', 'escala', 'tecnica', 'backing', 'ouvido', 'revisao', 'diagnostico'];

const isText = (value: unknown): value is string => typeof value === 'string' && value !== '' && value.length <= 100;
const isNumber = (value: unknown, low: number, high: number): value is number =>
  typeof value === 'number' && value >= low && value <= high;

/** Confere um registro vindo de fora; `null` se não for reconhecido. */
export function parseRecord(value: unknown): PracticeRecord | null {
  if (typeof value !== 'object' || value === null) return null;
  const raw = value as Record<string, unknown>;
  const { id, at, session } = raw;
  if (!isText(id) || !isNumber(at, 0, 8.64e15) || !isText(session)) return null;
  const base = { id, at, session };
  switch (raw.type) {
    case 'execucao':
      return isText(raw.exercise) && isNumber(raw.bpm, 20, 400) && RATINGS.includes(raw.rating as Rating)
        ? { ...base, type: 'execucao', exercise: raw.exercise, bpm: raw.bpm, rating: raw.rating as Rating }
        : null;
    case 'tempo':
      return BLOCKS.includes(raw.block as string) && isText(raw.item) && isNumber(raw.seconds, 0, 86_400)
        ? { ...base, type: 'tempo', block: raw.block as TimeRecord['block'], item: raw.item, seconds: raw.seconds }
        : null;
    case 'diagnostico': {
      const best = (raw.best ?? {}) as Record<string, unknown>;
      return {
        ...base,
        type: 'diagnostico',
        best: Object.fromEntries(
          SKILLS.map((skill) => [skill, isNumber(best[skill], 20, 400) ? best[skill] : null]),
        ) as DiagnosisRecord['best'],
      };
    }
    case 'autoavaliacao':
      return isText(raw.item) && Number.isInteger(raw.score) && isNumber(raw.score, 1, 5)
        ? { ...base, type: 'autoavaliacao', item: raw.item, score: raw.score }
        : null;
    default:
      return null;
  }
}

/** União por identificador, em ordem de data. */
export function merge(current: readonly PracticeRecord[], incoming: readonly PracticeRecord[]): PracticeRecord[] {
  const byId = new Map([...incoming, ...current].map((record) => [record.id, record]));
  return [...byId.values()].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
}
