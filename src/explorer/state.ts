/** O que o explorador lembra entre uma visita e outra. */

import { findPattern } from '../theory/catalog';
import type { LabelMode } from '../theory/layers';
import type { NoteNaming } from '../theory/notes';
import type { FingeringSystem } from '../theory/positions';

export interface ExplorerState {
  rootPitch: number;
  patternId: string;
  /** `null` = braço inteiro. */
  position: number | null;
  above: boolean;
  system: FingeringSystem;
  labels: LabelMode;
  naming: NoteNaming;
  frets: number;
  chord: { rootPitch: number; patternId: string } | null;
}

export const FRET_OPTIONS = [20, 21, 22, 24];

export const initialState: ExplorerState = {
  rootPitch: 9,
  patternId: 'pent-menor',
  position: 1,
  above: false,
  system: 'caged',
  labels: 'notas',
  naming: 'cifra',
  frets: 22,
  chord: null,
};

const KEY = 'explorador-v1';

const isPitch = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < 12;

/** Descarta qualquer valor que não reconheça, em vez de quebrar a página. */
export function parseState(text: string | null): ExplorerState {
  if (!text) return initialState;
  let raw: Partial<Record<keyof ExplorerState, unknown>>;
  try {
    raw = JSON.parse(text) as typeof raw;
  } catch {
    return initialState;
  }
  if (typeof raw !== 'object' || raw === null) return initialState;

  const oneOf = <T,>(value: unknown, options: readonly T[], fallback: T): T =>
    options.includes(value as T) ? (value as T) : fallback;
  const chord = raw.chord as ExplorerState['chord'] | undefined;
  return {
    rootPitch: isPitch(raw.rootPitch) ? raw.rootPitch : initialState.rootPitch,
    patternId:
      typeof raw.patternId === 'string' && findPattern(raw.patternId) ? raw.patternId : initialState.patternId,
    position: oneOf(raw.position, [null, 1, 2, 3, 4, 5, 6, 7], initialState.position),
    above: raw.above === true,
    system: oneOf(raw.system, ['caged', '3-por-corda'], initialState.system),
    labels: oneOf(raw.labels, ['notas', 'graus', 'intervalos'], initialState.labels),
    naming: oneOf(raw.naming, ['cifra', 'solfejo'], initialState.naming),
    frets: oneOf(raw.frets, FRET_OPTIONS, initialState.frets),
    chord:
      chord && isPitch(chord.rootPitch) && findPattern(chord.patternId)?.kind === 'acorde'
        ? { rootPitch: chord.rootPitch, patternId: chord.patternId }
        : null,
  };
}

export function loadState(): ExplorerState {
  try {
    return parseState(localStorage.getItem(KEY));
  } catch {
    return initialState;
  }
}

export function saveState(state: ExplorerState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Sem armazenamento, o explorador só não lembra a última escolha.
  }
}
