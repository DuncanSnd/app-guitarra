/** Dias, semanas e minutos praticados. Módulo puro: usa o fuso do aparelho. */

import type { PracticeRecord } from '../data/records';
import { DAY } from './config';

/** Dias inteiros, contados pelo calendário local: não erra no horário de verão. */
export function dayNumber(at: number): number {
  const date = new Date(at);
  return Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
}

/** Meio-dia do dia, para formatar a data sem risco de mudar de dia. */
export const dayDate = (day: number): Date => {
  const utc = new Date(day * 86_400_000);
  return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate(), 12);
};

/** Segunda-feira da semana do dia. */
export const weekStart = (day: number): number => day - ((((day + 3) % 7) + 7) % 7);

export function secondsByDay(records: readonly PracticeRecord[]): Map<number, number> {
  const days = new Map<number, number>();
  for (const record of records) {
    if (record.type !== 'tempo') continue;
    const day = dayNumber(record.at);
    days.set(day, (days.get(day) ?? 0) + record.seconds);
  }
  return days;
}

/** Tolera alguns segundos: uma sessão de 5 minutos pode terminar em 4:55. */
export const countsAsPracticed = (seconds: number): boolean => seconds >= DAY.minimumMinutes * 60 - 15;

export interface WeekDay {
  day: number;
  seconds: number;
  practiced: boolean;
  today: boolean;
}

/** De segunda a domingo. */
export function weekOf(records: readonly PracticeRecord[], now: number): WeekDay[] {
  const today = dayNumber(now);
  const days = secondsByDay(records);
  return Array.from({ length: 7 }, (_, index) => {
    const day = weekStart(today) + index;
    const seconds = days.get(day) ?? 0;
    return { day, seconds, practiced: countsAsPracticed(seconds), today: day === today };
  });
}

/** Dias desde o primeiro registro; `0` antes dele. */
export const daysSinceStart = (records: readonly PracticeRecord[], now: number): number =>
  records.length === 0 ? 0 : dayNumber(now) - dayNumber(records[0]!.at);

export const minutesText = (seconds: number): string => {
  const minutes = Math.round(seconds / 60);
  return minutes === 0 && seconds > 0 ? 'menos de 1 min' : `${minutes} min`;
};
