/** Tiny IndexedDB key/value store for saves of ROMs opened from the device. */

const DB_NAME = "emulagba";
const STORE = "saves";

const open = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const run = async <T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest,
): Promise<T> => {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
};

export const localGet = (key: string) =>
  run<Blob | undefined>("readonly", (s) => s.get(key)).then((v) => v ?? null);

export const localSet = (key: string, value: Blob) =>
  run<void>("readwrite", (s) => s.put(value, key));

export const localDelete = (key: string) =>
  run<void>("readwrite", (s) => s.delete(key));
