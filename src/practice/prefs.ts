/** Escolhas da tela inicial e a sessão interrompida. Ficam neste aparelho. */

import { load, oneOf, readObject, store } from '../play/settings';
import { dayNumber } from './calendar';
import { EASY_MINUTES, MINUTE_OPTIONS, WEEK_GOAL, type Minutes } from './config';
import { validPlan, type SessionPlan } from './plan';

const KEY = 'pratica-v1';
const PROGRESS_KEY = 'sessao-v1';

export interface Preferences {
  minutes: Minutes;
  /** Dias por semana. */
  goal: number;
  /** Último backup exportado; `null` = nunca. */
  backupAt: number | null;
}

export function parsePreferences(text: string | null): Preferences {
  const raw = readObject(text);
  return {
    minutes: oneOf(raw.minutes, MINUTE_OPTIONS, EASY_MINUTES),
    goal: oneOf(raw.goal, WEEK_GOAL.options, WEEK_GOAL.initial),
    backupAt: typeof raw.backupAt === 'number' ? raw.backupAt : null,
  };
}

export const loadPreferences = (): Preferences => load(KEY, parsePreferences);
export function changePreferences(change: Partial<Preferences>): Preferences {
  const next = { ...loadPreferences(), ...change };
  store(KEY, next);
  return next;
}

export interface Progress {
  plan: SessionPlan;
  /** Próximo item a tocar. */
  index: number;
  day: number;
}

/** Só vale no mesmo dia. */
export function parseProgress(text: string | null, now: number): Progress | null {
  const raw = readObject(text) as Partial<Progress>;
  try {
    const { plan, index, day } = raw;
    return plan && validPlan(plan) && plan.items[index!] && day === dayNumber(now) ? { plan, index: index!, day } : null;
  } catch {
    return null;
  }
}

export const loadProgress = (): Progress | null => load(PROGRESS_KEY, (text) => parseProgress(text, Date.now()));
export const saveProgress = (plan: SessionPlan, index: number): void =>
  store(PROGRESS_KEY, { plan, index, day: dayNumber(Date.now()) });
export const clearProgress = (): void => store(PROGRESS_KEY, {});
