export type DeliverySyncState =
  | "ready"
  | "saved_locally"
  | "waiting_for_network"
  | "synchronizing"
  | "server_verified"
  | "rejected"
  | "retry_required";

export type DeliveryIntent = {
  orderItemId: string;
  idempotencyKey: string;
  createdAt: string;
  updatedAt: string;
  state: DeliverySyncState;
  attempts: number;
  lastError?: string;
};

const DB_NAME = "selbu-delivery-intents";
const STORE_NAME = "intents";
const DB_VERSION = 2;
const LOCK_STORE = "locks";
const LOCK_NAME = "delivery-confirmation-sync";

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("IndexedDB haipatikani kwenye kifaa hiki."));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "orderItemId" });
      }
      if (!db.objectStoreNames.contains(LOCK_STORE)) {
        db.createObjectStore(LOCK_STORE, { keyPath: "name" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Imeshindikana kufungua hifadhi ya offline."));
  });
}

function transact<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDatabase().then((db) => new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, mode);
    const request = operation(tx.objectStore(STORE_NAME));
    let result!: T;
    request.onsuccess = () => { result = request.result; };
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed."));
    tx.oncomplete = () => { db.close(); resolve(result); };
    tx.onerror = () => { db.close(); reject(tx.error ?? new Error("IndexedDB transaction failed.")); };
    tx.onabort = () => { db.close(); reject(tx.error ?? new Error("IndexedDB transaction aborted.")); };
  }));
}

/** Cross-tab lock fallback; server idempotency remains authoritative. */
export async function withDeliverySyncLock<T>(work: () => Promise<T>): Promise<T | null> {
  if (typeof navigator === "undefined") return null;
  if (navigator.locks?.request) return navigator.locks.request("selbu-delivery-intent-sync", { mode: "exclusive" }, work);
  const owner = crypto.randomUUID();
  const db = await openDatabase();
  const acquired = await new Promise<boolean>((resolve, reject) => {
    const tx = db.transaction(LOCK_STORE, "readwrite");
    const store = tx.objectStore(LOCK_STORE);
    const get = store.get(LOCK_NAME);
    let ok = false;
    get.onsuccess = () => {
      const current = get.result as { name: string; owner: string; expiresAt: number } | undefined;
      if (!current || current.expiresAt <= Date.now()) {
        store.put({ name: LOCK_NAME, owner, expiresAt: Date.now() + 45000 });
        ok = true;
      }
    };
    tx.oncomplete = () => resolve(ok);
    tx.onerror = () => reject(tx.error ?? new Error("Sync lock failed."));
    tx.onabort = () => reject(tx.error ?? new Error("Sync lock aborted."));
  });
  db.close();
  if (!acquired) return null;
  try { return await work(); }
  finally {
    const releaseDb = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = releaseDb.transaction(LOCK_STORE, "readwrite");
      const store = tx.objectStore(LOCK_STORE);
      const get = store.get(LOCK_NAME);
      get.onsuccess = () => { if (get.result?.owner === owner) store.delete(LOCK_NAME); };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Sync unlock failed."));
      tx.onabort = () => reject(tx.error ?? new Error("Sync unlock aborted."));
    });
    releaseDb.close();
  }
}
export async function enqueueDeliveryIntent(orderItemId: string): Promise<DeliveryIntent> {
  if (!/^[0-9a-f-]{36}$/i.test(orderItemId)) throw new Error("Oda item ID si sahihi.");
  const existing = await transact<DeliveryIntent | undefined>("readonly", (store) => store.get(orderItemId));
  if (existing) return existing;
  const now = new Date().toISOString();
  const intent: DeliveryIntent = {
    orderItemId,
    idempotencyKey: crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
    state: navigator.onLine ? "saved_locally" : "waiting_for_network",
    attempts: 0,
  };
  try {
    await transact<IDBValidKey>("readwrite", (store) => store.add(intent));
    return intent;
  } catch {
    // A second tab may win the unique-key insert; return its committed intent.
    const concurrent = await transact<DeliveryIntent | undefined>("readonly", (store) => store.get(orderItemId));
    if (concurrent) return concurrent;
    throw new Error("Imeshindikana kuhifadhi ombi la offline.");
  }
}

export async function listDeliveryIntents(): Promise<DeliveryIntent[]> {
  return transact<DeliveryIntent[]>("readonly", (store) => store.getAll());
}

export async function updateDeliveryIntent(
  orderItemId: string,
  update: Partial<Pick<DeliveryIntent, "state" | "attempts" | "lastError">>,
): Promise<void> {
  await openDatabase().then((db) => new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const get = store.get(orderItemId);
    get.onsuccess = () => {
      if (!get.result) return;
      store.put({ ...get.result, ...update, updatedAt: new Date().toISOString() });
    };
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error ?? new Error("IndexedDB update failed.")); };
    tx.onabort = () => { db.close(); reject(tx.error ?? new Error("IndexedDB update aborted.")); };
  }));
}

export async function removeDeliveryIntent(orderItemId: string): Promise<void> {
  await transact<undefined>("readwrite", (store) => store.delete(orderItemId));
}

/**
 * Synchronization deliberately requires an online PIN provider. The PIN is passed
 * directly to the network callback and is never accepted by, or persisted in, IndexedDB.
 * A missing session/PIN leaves the intent retryable; only an explicit serverVerified
 * response can transition it to server_verified and remove it.
 */
export async function syncDeliveryIntents(
  obtainOnlineAuthorization: (intent: DeliveryIntent) => Promise<string | null>,
  submit: (intent: DeliveryIntent, pin: string) => Promise<"verified" | "rejected" | "retry">,
): Promise<void> {
  if (typeof navigator === "undefined" || !navigator.onLine) {
    const intents = await listDeliveryIntents();
    await Promise.all(intents.map((item) => updateDeliveryIntent(item.orderItemId, { state: "waiting_for_network" })));
    return;
  }

  const run = async () => {
    for (const intent of await listDeliveryIntents()) {
      const pin = await obtainOnlineAuthorization(intent);
      if (!pin) {
        await updateDeliveryIntent(intent.orderItemId, { state: "retry_required", lastError: "PIN/session required" });
        continue;
      }
      await updateDeliveryIntent(intent.orderItemId, { state: "synchronizing", attempts: intent.attempts + 1, lastError: undefined });
      try {
        const result = await submit(intent, pin);
        if (result === "verified") {
          await updateDeliveryIntent(intent.orderItemId, { state: "server_verified", lastError: undefined });
          await removeDeliveryIntent(intent.orderItemId);
        } else if (result === "rejected") {
          await updateDeliveryIntent(intent.orderItemId, { state: "rejected", lastError: "Server rejected this stale or unauthorized request." });
        } else {
          await updateDeliveryIntent(intent.orderItemId, { state: "retry_required", lastError: "Network or server temporarily unavailable." });
        }
      } catch {
        await updateDeliveryIntent(intent.orderItemId, { state: "retry_required", lastError: "Synchronization failed; retry when online." });
      }
    }
  };

  if (navigator.locks?.request) {
    await navigator.locks.request("selbu-delivery-intent-sync", run);
  } else {
    // IndexedDB uniqueness and server idempotency still protect duplicate tabs.
    await run();
  }
}
