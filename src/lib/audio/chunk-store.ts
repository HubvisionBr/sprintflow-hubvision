/**
 * Cópia dos pedaços da gravação ao vivo no próprio computador (IndexedDB), até subirem.
 * Se a internet cair ou a página fechar, nada se perde: ao abrir de novo, os pedaços
 * guardados aparecem para enviar. Sem IndexedDB (aba anônima, por exemplo) tudo segue,
 * só sem essa cópia.
 */

export type StoredChunk = {
  key: string;
  recordingId: string;
  planningId: string;
  projectId: string | null;
  idx: number;
  startSeconds: number;
  durationSeconds: number;
  blob: Blob;
  savedAt: number;
};

const DB = "sprintflow-gravador";
const STORE = "pedacos";

export const storedKey = (recordingId: string, idx: number) => `${recordingId}:${idx}`;

let opening: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  if (opening) return opening;
  opening = new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: "key" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return opening;
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  return db().then(
    (d) =>
      new Promise<T | null>((resolve) => {
        if (!d) return resolve(null);
        try {
          const req = fn(d.transaction(STORE, mode).objectStore(STORE));
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      })
  );
}

export async function saveStoredChunk(c: StoredChunk) {
  await run("readwrite", (s) => s.put(c));
}

export async function removeStoredChunk(key: string) {
  await run("readwrite", (s) => s.delete(key));
}

export async function listStoredChunks(): Promise<StoredChunk[]> {
  const all = (await run<StoredChunk[]>("readonly", (s) => s.getAll() as IDBRequest<StoredChunk[]>)) ?? [];
  return all.sort((a, b) => a.savedAt - b.savedAt || a.idx - b.idx);
}
