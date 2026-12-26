/** Web counterpart of Android's OfflineLibraryPlugin: one encrypted copy of the church data in this browser.
 *  The key can't be exported from the browser, and signing out deletes both the copy and the key. */
const DATABASE = 'qnlbc-offline-library';
const STORE = 'library';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => { request.result.createObjectStore(STORE); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = work(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = transaction.onerror = () => reject(transaction.error ?? request.error);
    });
  } finally { database.close(); }
}

type Stored = { key: CryptoKey; iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer };

export const webOfflineLibrary = {
  async read(): Promise<{ value?: string } | undefined> {
    const stored = await run<Stored | undefined>('readonly', store => store.get('current'));
    if (!stored) return undefined;
    const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: stored.iv }, stored.key, stored.data);
    return { value: new TextDecoder().decode(data) };
  },
  async write({ value }: { value: string }): Promise<void> {
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(value));
    await run('readwrite', store => store.put({ key, iv, data } satisfies Stored, 'current'));
  },
  async clear(): Promise<void> {
    await run('readwrite', store => store.clear());
  },
};
