/**
 * High-performance IndexedDB Chunk Store
 * Provides local caching and offline simulation for Discord storage chunks
 */

const DB_NAME = 'DisboxChunkStore';
const DB_VERSION = 3;
const STORE_NAME = 'chunks';
const META_STORE = 'chunkMeta';
const META_INDEX = 'byStoredAt';
const MAX_ENTRY_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 días

interface ChunkMeta {
  key: string;
  storedAt: number;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = event => {
      const db = (event.target as IDBOpenDBRequest).result;
      const tx = (event.target as IDBOpenDBRequest).transaction;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
      let metaStore: IDBObjectStore | null = null;
      if (!db.objectStoreNames.contains(META_STORE)) {
        metaStore = db.createObjectStore(META_STORE, { keyPath: 'key' });
      } else if (tx) {
        metaStore = tx.objectStore(META_STORE);
      }
      if (metaStore && !metaStore.indexNames.contains(META_INDEX)) {
        metaStore.createIndex(META_INDEX, 'storedAt');
      }

      // Las entradas de v1 se guardaban como { data: ArrayBuffer } y no tenían
      // metadata. Sin esta migración nunca caducan y se leen con la rama legacy
      // en cada descarga. Se normaliza todo dentro de la transacción de upgrade.
      if (tx && event.oldVersion < 3 && metaStore && db.objectStoreNames.contains(STORE_NAME)) {
        const chunks = tx.objectStore(STORE_NAME);
        const targetMeta = metaStore;
        const migratedAt = Date.now();
        const cursorRequest = chunks.openCursor();
        cursorRequest.onsuccess = () => {
          const cursor = cursorRequest.result;
          if (!cursor) return;
          const key = String(cursor.key);
          const value = cursor.value as ArrayBuffer | { data?: ArrayBuffer } | undefined;
          const normalized =
            value instanceof ArrayBuffer
              ? value
              : value && value.data instanceof ArrayBuffer
                ? value.data
                : null;
          if (normalized && normalized !== value) cursor.update(normalized);
          const metaRequest = targetMeta.get(key);
          metaRequest.onsuccess = () => {
            if (!metaRequest.result) {
              targetMeta.put({ key, storedAt: migratedAt } satisfies ChunkMeta);
            }
          };
          cursor.continue();
        };
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('No se pudo abrir DisboxChunkStore.'));
    request.onblocked = () =>
      reject(new Error('La caché local está bloqueada por otra pestaña. Ciérrala y vuelve a intentarlo.'));
  });
}

/**
 * Borra entradas con más de 30 días dentro de la misma transacción de escritura.
 * No altera la API pública del módulo.
 */
function pruneOldEntries(chunks: IDBObjectStore, meta: IDBObjectStore, now: number): void {
  const cursorRequest = meta.index(META_INDEX).openCursor(IDBKeyRange.upperBound(now - MAX_ENTRY_AGE_MS));
  cursorRequest.onsuccess = () => {
    const cursor = cursorRequest.result;
    if (!cursor) return;
    const entry = cursor.value as ChunkMeta;
    chunks.delete(entry.key);
    cursor.delete();
    cursor.continue();
  };
}

/** Envuelve una transacción resolviendo sólo cuando IndexedDB la confirma (oncomplete). */
function runTransaction<T>(
  db: IDBDatabase,
  stores: string[],
  mode: IDBTransactionMode,
  body: (tx: IDBTransaction, setResult: (value: T) => void) => void,
  initialResult: T
): Promise<T> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let result = initialResult;

    const fail = (error: unknown) => {
      if (settled) return;
      settled = true;
      db.close();
      reject(error instanceof Error ? error : new Error('Transacción IndexedDB fallida.'));
    };

    try {
      const tx = db.transaction(stores, mode);
      tx.oncomplete = () => {
        if (settled) return;
        settled = true;
        db.close();
        resolve(result);
      };
      tx.onerror = () => fail(tx.error || new Error('Error en la transacción IndexedDB.'));
      tx.onabort = () => fail(tx.error || new Error('Transacción IndexedDB cancelada.'));
      body(tx, value => {
        result = value;
      });
    } catch (err) {
      fail(err);
    }
  });
}

export async function storeChunkData(key: string, data: ArrayBuffer): Promise<void> {
  const db = await openDatabase();
  return runTransaction<void>(
    db,
    [STORE_NAME, META_STORE],
    'readwrite',
    tx => {
      const chunks = tx.objectStore(STORE_NAME);
      const meta = tx.objectStore(META_STORE);
      chunks.put(data, key);
      meta.put({ key, storedAt: Date.now() } satisfies ChunkMeta);
      pruneOldEntries(chunks, meta, Date.now());
    },
    undefined
  );
}

export async function getChunkData(key: string): Promise<ArrayBuffer | null> {
  const db = await openDatabase();
  let storedAt: number | undefined;
  const data = await runTransaction<ArrayBuffer | null>(
    db,
    [STORE_NAME, META_STORE],
    'readonly',
    (tx, setResult) => {
      const request = tx.objectStore(STORE_NAME).get(key);
      request.onsuccess = () => {
        // Compatibilidad con entradas escritas por versiones anteriores del store.
        const stored = request.result as ArrayBuffer | { data?: ArrayBuffer } | undefined;
        setResult(stored instanceof ArrayBuffer ? stored : stored?.data || null);
      };
      const metaRequest = tx.objectStore(META_STORE).get(key);
      metaRequest.onsuccess = () => {
        const meta = metaRequest.result as ChunkMeta | undefined;
        storedAt = typeof meta?.storedAt === 'number' ? meta.storedAt : undefined;
      };
    },
    null
  );

  // El pruning solo se ejecuta al escribir: sin esta comprobación, una sesión
  // que solo descarga nunca caducaría su caché.
  const expired =
    storedAt === undefined ||
    !Number.isFinite(storedAt) ||
    storedAt <= Date.now() - MAX_ENTRY_AGE_MS;
  if (data && expired) {
    await removeChunkData(key).catch(() => undefined);
    return null;
  }
  return data;
}

export async function removeChunkData(key: string): Promise<void> {
  const db = await openDatabase();
  return runTransaction<void>(
    db,
    [STORE_NAME, META_STORE],
    'readwrite',
    tx => {
      tx.objectStore(STORE_NAME).delete(key);
      tx.objectStore(META_STORE).delete(key);
    },
    undefined
  );
}

export async function clearAllChunks(): Promise<void> {
  const db = await openDatabase();
  return runTransaction<void>(
    db,
    [STORE_NAME, META_STORE],
    'readwrite',
    tx => {
      tx.objectStore(STORE_NAME).clear();
      tx.objectStore(META_STORE).clear();
    },
    undefined
  );
}
