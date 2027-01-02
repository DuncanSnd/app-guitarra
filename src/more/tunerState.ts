/** O que o afinador lembra. Fica neste aparelho, fora do backup: as entradas são dele. */

import { INPUT_KINDS, type InputChoice, type InputKind } from '../audio/inputs';
import { clampReference, findTuning } from '../audio/tuner';
import { load, oneOf, readObject, store } from '../play/settings';

const KEY = 'afinador-v1';

export interface TunerState {
  reference: number;
  tuningId: string;
  input: InputChoice;
}

export function parseTunerState(text: string | null): TunerState {
  const raw = readObject(text);
  const input = (typeof raw.input === 'object' && raw.input !== null ? raw.input : {}) as Partial<InputChoice>;
  return {
    reference: clampReference(raw.reference),
    tuningId: findTuning(raw.tuningId).id,
    input: {
      kind: oneOf<InputKind | null>(input.kind, INPUT_KINDS, null),
      deviceId: typeof input.deviceId === 'string' ? input.deviceId : null,
    },
  };
}

export const loadTunerState = (): TunerState => load(KEY, parseTunerState);
export const saveTunerState = (state: TunerState): void => store(KEY, state);
