/** Todos os valores que regem a prática, em um só lugar. */

export const MINUTE_OPTIONS = [5, 10, 15, 20, 30] as const;
export type Minutes = (typeof MINUTE_OPTIONS)[number];

export type BlockKind = 'aquecimento' | 'escala' | 'tecnica' | 'backing' | 'ouvido' | 'revisao';

/** Minutos de cada bloco, na ordem em que acontecem. */
export const SESSION_TABLE: Record<Minutes, Record<BlockKind, number>> = {
  5: { aquecimento: 1, escala: 2, tecnica: 0, backing: 2, ouvido: 0, revisao: 0 },
  10: { aquecimento: 1, escala: 3, tecnica: 2, backing: 3, ouvido: 0, revisao: 1 },
  15: { aquecimento: 2, escala: 4, tecnica: 3, backing: 3, ouvido: 2, revisao: 1 },
  20: { aquecimento: 2, escala: 5, tecnica: 4, backing: 5, ouvido: 3, revisao: 1 },
  30: { aquecimento: 3, escala: 7, tecnica: 6, backing: 8, ouvido: 5, revisao: 1 },
};

/** O treino de ouvido chega na etapa 4. Até lá, o tempo dele vai para estes blocos, nesta ordem. */
export const EAR_READY = false;
export const EAR_SUBSTITUTES: readonly BlockKind[] = ['backing', 'escala', 'tecnica'];

/** A partir disso, o bloco se divide em dois exercícios. */
export const SPLIT_MINUTES = 4;

/** Tempo de leitura antes de tocar. Nunca passa de uma parte do bloco. */
export const PREPARE_SECONDS = { known: 12, first: 25, maxShare: 0.22 };
/** Compassos de pausa depois de cada execução; o último traz a contagem. */
export const PAUSE_BARS = 2;

export const PROGRESSION = {
  cleanRuns: 3,
  raiseBpm: 4,
  failedRuns: 2,
  dropFactor: 0.9,
  /** Execuções limpas seguidas, no BPM-alvo, para dominar. */
  masteryRuns: 3,
};

/** Dias até cada revisão do que foi dominado. */
export const REVIEW_DAYS = [1, 3, 7, 14, 30] as const;

/** Unidades abertas ao mesmo tempo: a sessão alterna entre elas. */
export const OPEN_UNITS = 2;

export const DIAGNOSIS = {
  tempos: [60, 76, 92, 108, 124, 140],
  /** Quanto do maior BPM limpo vira o BPM inicial. */
  startFactor: 0.85,
  /** Pausas seguidas sem resposta que encerram o teste. */
  unanswered: 2,
};

export const DAY = {
  /** Minutos para o dia contar como praticado. */
  minimumMinutes: 5,
  /** A partir daqui, o app sugere encerrar. */
  limitMinutes: 30,
};
export const WEEK_GOAL = { initial: 5, options: [3, 4, 5, 6, 7] };

/** Retomada: lembretes de cuidado e sessões curtas. */
export const EASY_DAYS = 14;
export const EASY_MINUTES: Minutes = 10;

export const BACKUP_REMINDER_DAYS = 14;
