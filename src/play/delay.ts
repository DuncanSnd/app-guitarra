/**
 * Atraso do fone Bluetooth, ajustado de ouvido. Vale só para o que aparece na tela e fica neste
 * aparelho: não entra no backup.
 */

import { load, store } from './settings';

const KEY = 'atraso-visual-v1';
export const MAX_DELAY_MS = 800;

export function parseDelay(text: string | null): number {
  const value = Number(text ?? 0);
  return Number.isFinite(value) ? Math.min(MAX_DELAY_MS, Math.max(0, Math.round(value))) : 0;
}

export const loadDelay = (): number => load(KEY, parseDelay);
export const saveDelay = (ms: number): void => store(KEY, ms);
