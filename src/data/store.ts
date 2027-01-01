/** Guarda os registros no IndexedDB e os mantém na memória para as telas. */

import { useSyncExternalStore } from 'react';
import { merge, parseRecord, type NewRecord, type PracticeRecord } from './records';

const DATABASE = 'guitarra';
const STORE = 'registros';
/** Cópia imediata de cada registro: o navegador pode fechar a página antes de o banco terminar. */
const PENDING = 'pendente-';

interface Snapshot {
  ready: boolean;
  records: readonly PracticeRecord[];
  /** O navegador não deixou gravar: a prática continua, mas se perde ao fechar. */
  failed: boolean;
}

let snapshot: Snapshot = { ready: false, records: [], failed: false };
const listeners = new Set<() => void>();
let opening: Promise<IDBDatabase> | null = null;
let loading: Promise<void> | null = null;

function publish(next: Partial<Snapshot>): void {
  snapshot = { ...snapshot, ...next };
  for (const listener of listeners) listener();
}

const done = <T,>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

function open(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close();
        opening = null;
      };
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  });
  opening.catch(() => (opening = null));
  return opening;
}

function readPending(): PracticeRecord[] {
  try {
    return Object.keys(localStorage)
      .filter((key) => key.startsWith(PENDING))
      .flatMap((key) => {
        try {
          return parseRecord(JSON.parse(localStorage.getItem(key)!)) ?? [];
        } catch {
          return [];
        }
      });
  } catch {
    return [];
  }
}

function keepPending(record: PracticeRecord): boolean {
  try {
    localStorage.setItem(PENDING + record.id, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

function dropPending(records: readonly PracticeRecord[]): void {
  try {
    for (const { id } of records) localStorage.removeItem(PENDING + id);
  } catch {
    // Sem armazenamento, não há cópia para apagar.
  }
}

export function loadRecords(): Promise<void> {
  loading ??= (async () => {
    const pending = readPending();
    publish({ records: merge(snapshot.records, pending) });
    if (pending.length > 0) void write(pending).then((stored) => stored && dropPending(pending));
    try {
      const database = await open();
      const all = await done(database.transaction(STORE).objectStore(STORE).getAll());
      // O que foi tocado enquanto carregava também entra.
      publish({ ready: true, records: merge(snapshot.records, all.flatMap((item) => parseRecord(item) ?? [])) });
    } catch {
      publish({ ready: true, failed: true });
    }
  })();
  return loading;
}

async function write(added: readonly PracticeRecord[]): Promise<boolean> {
  try {
    const database = await open();
    const transaction = database.transaction(STORE, 'readwrite');
    for (const record of added) transaction.objectStore(STORE).put(record);
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
    });
    return true;
  } catch {
    return false;
  }
}

/** Aparece na tela na hora; devolve se também ficou gravado. */
export async function saveRecords(added: readonly PracticeRecord[]): Promise<boolean> {
  if (added.length === 0) return true;
  publish({ records: merge(snapshot.records, added) });
  const stored = await write(added);
  if (!stored) publish({ failed: true });
  return stored;
}

export function record(entry: NewRecord): void {
  const item = { ...entry, id: crypto.randomUUID(), at: Date.now() } as PracticeRecord;
  publish({ records: merge(snapshot.records, [item]) });
  const kept = keepPending(item);
  void write([item]).then((stored) => {
    if (stored) dropPending([item]);
    else if (!kept) publish({ failed: true });
  });
}

export const currentRecords = (): readonly PracticeRecord[] => snapshot.records;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  void loadRecords();
  return () => listeners.delete(listener);
}

export const useRecords = (): Snapshot => useSyncExternalStore(subscribe, () => snapshot);

/** Pede ao navegador para não apagar os dados quando faltar espaço. */
export async function askToPersist(): Promise<boolean> {
  try {
    return (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch {
    return false;
  }
}
