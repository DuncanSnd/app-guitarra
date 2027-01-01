/** Cópia de segurança em JSON. Importar é unir: nada é apagado nem duplicado. Módulo puro. */

import { merge, parseRecord, type PracticeRecord } from './records';

const APP = 'app-guitarra';
const VERSION = 1;

export function createBackup(records: readonly PracticeRecord[], now: number): string {
  return JSON.stringify({ app: APP, version: VERSION, exportedAt: new Date(now).toISOString(), records }, null, 1);
}

/** `guitarra-2027-01-31.json`, pela data local. */
export function backupName(now: number): string {
  const date = new Date(now);
  const part = (value: number): string => String(value).padStart(2, '0');
  return `guitarra-${date.getFullYear()}-${part(date.getMonth() + 1)}-${part(date.getDate())}.json`;
}

export interface BackupContent {
  records: PracticeRecord[];
  /** Registros que esta versão não entendeu. */
  skipped: number;
}

export class BackupError extends Error {}

export function readBackup(text: string): BackupContent {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupError('O arquivo não é um backup válido. Nada foi alterado.');
  }
  const content = raw as { app?: unknown; version?: unknown; records?: unknown } | null;
  if (typeof content !== 'object' || content === null || content.app !== APP || !Array.isArray(content.records)) {
    throw new BackupError('Este arquivo não é um backup deste app. Nada foi alterado.');
  }
  if (typeof content.version !== 'number' || content.version > VERSION) {
    throw new BackupError('O backup veio de uma versão mais nova do app. Atualize o app neste aparelho e tente de novo.');
  }
  const records = content.records.flatMap((item) => parseRecord(item) ?? []);
  return { records, skipped: content.records.length - records.length };
}

/** Só o que ainda não existe aqui. */
export function missing(current: readonly PracticeRecord[], incoming: readonly PracticeRecord[]): PracticeRecord[] {
  const known = new Set(current.map((record) => record.id));
  return merge([], incoming).filter((record) => !known.has(record.id));
}
