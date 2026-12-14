/**
 * Device keystore. Private keys and category keys never leave this device: they are kept in IndexedDB
 * (or in memory when IndexedDB is unavailable, e.g. private browsing) and are never sent to the server.
 */
import type { IdentityKeys } from '@edoctour/crypto';

const DB_NAME = 'edoctour-keys';
const STORE = 'kv';
const memory = new Map<string, unknown>();

export const storageKind = (): 'indexeddb' | 'memory' => (typeof indexedDB !== 'undefined' ? 'indexeddb' : 'memory');

let dbp: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
  });
}

async function get<T>(key: string): Promise<T | null> {
  if (storageKind() === 'memory') return (memory.get(key) as T) ?? null;
  return ((await run('readonly', (s) => s.get(key))) as T | undefined) ?? null;
}
async function put(key: string, value: unknown): Promise<void> {
  if (storageKind() === 'memory') { memory.set(key, value); return; }
  await run('readwrite', (s) => s.put(value, key));
}

export const saveIdentity = (userId: string, keys: IdentityKeys) => put(`id:${userId}`, keys);
export const loadIdentity = (userId: string) => get<IdentityKeys>(`id:${userId}`);

/** Category keys by category (GEN, MED, LAB, NOTE, MH, SRH) for one patient record. Merges with what is stored. */
export async function saveCategoryKeys(patientId: string, map: Record<string, string>): Promise<void> {
  await put(`ck:${patientId}`, { ...(await loadCategoryKeys(patientId)), ...map });
}
export const loadCategoryKeys = async (patientId: string): Promise<Record<string, string>> => (await get<Record<string, string>>(`ck:${patientId}`)) ?? {};

export async function clearAll(): Promise<void> {
  memory.clear();
  if (storageKind() === 'indexeddb') await run('readwrite', (s) => s.clear());
}
