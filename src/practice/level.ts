/** Em que ponto está cada exercício, recalculado a partir dos registros. Módulo puro. */

import type { PracticeRecord } from '../data/records';
import { clampBpm } from '../music/metronome';
import { dayNumber } from './calendar';
import { DIAGNOSIS, PROGRESSION, REVIEW_DAYS } from './config';
import type { Exercise } from './exercises';

export interface Mastery {
  at: number;
  /** Índice em `REVIEW_DAYS`. */
  stage: number;
  /** Dia em que a revisão vence; ver `dayNumber`. */
  dueDay: number;
}

export interface Level {
  bpm: number;
  cleanStreak: number;
  failStreak: number;
  /** Maior BPM com execução limpa. */
  bestClean: number | null;
  runs: number;
  lastAt: number | null;
  mastery: Mastery | null;
}

/** O diagnóstico é em colcheias; tercinas, por exemplo, pedem BPM menor. */
function suggestedBpm(exercise: Exercise, best: number): number {
  const perBeat = exercise.voicings ? 1 : exercise.perBeat / 2;
  return clampBpm((best * DIAGNOSIS.startFactor) / perBeat);
}

export function levelOf(exercise: Exercise, records: readonly PracticeRecord[]): Level {
  const { start, target } = exercise.bpm;
  const level: Level = {
    bpm: start,
    cleanStreak: 0,
    failStreak: 0,
    bestClean: null,
    runs: 0,
    lastAt: null,
    mastery: null,
  };

  const master = (at: number): void => {
    level.mastery = { at, stage: 0, dueDay: dayNumber(at) + REVIEW_DAYS[0] };
  };

  for (const record of records) {
    if (record.type === 'diagnostico' && exercise.skill && exercise.block !== 'diagnostico') {
      const best = record.best[exercise.skill];
      if (best === null) continue;
      const suggested = suggestedBpm(exercise, best);
      level.bpm = Math.max(level.bpm, Math.min(suggested, target));
      if (suggested >= target && !level.mastery) master(record.at);
      continue;
    }
    if (record.type !== 'execucao' || record.exercise !== exercise.id) continue;

    const { bpm, rating, at } = record;
    const clean = rating === 'limpa';
    level.runs++;
    level.lastAt = at;
    level.bpm = bpm;
    level.cleanStreak = clean ? level.cleanStreak + 1 : 0;
    level.failStreak = rating === 'nao-saiu' ? level.failStreak + 1 : 0;
    if (clean) level.bestClean = Math.max(level.bestClean ?? 0, bpm);

    if (level.mastery) {
      // Só a primeira resposta do dia da revisão conta; depois dela, a próxima data já mudou.
      const day = dayNumber(at);
      if (day >= level.mastery.dueDay) {
        if (clean) {
          const stage = Math.min(level.mastery.stage + 1, REVIEW_DAYS.length - 1);
          level.mastery = { ...level.mastery, stage, dueDay: day + REVIEW_DAYS[stage]! };
        } else if (rating === 'nao-saiu') {
          level.mastery = { ...level.mastery, stage: 0, dueDay: day + REVIEW_DAYS[0] };
        }
      }
    } else if (bpm >= target && level.cleanStreak >= PROGRESSION.masteryRuns) {
      master(at);
    }

    if (level.cleanStreak >= PROGRESSION.cleanRuns && bpm < target) {
      level.bpm = clampBpm(Math.min(bpm + PROGRESSION.raiseBpm, target));
      level.cleanStreak = 0;
    } else if (level.failStreak >= PROGRESSION.failedRuns) {
      level.bpm = clampBpm(bpm * PROGRESSION.dropFactor);
      level.failStreak = 0;
    }
  }
  return level;
}
