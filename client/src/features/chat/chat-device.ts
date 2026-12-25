import { registerChatDevice, type ChatPublicKey } from './chat-api';
import {
  generateDeviceKeyPair,
  importDevicePrivateKey,
} from './chat-crypto';

const DATABASE_NAME = 'hackathon-team-chat';
const DATABASE_VERSION = 1;
const STORE_NAME = 'devices';

export type ChatDeviceHandle = {
  id: string;
  privateKey: CryptoKey;
  publicKey: ChatPublicKey;
};

type StoredDevice =
  | {
      id: string;
      privateKeyPkcs8: string;
      publicKey: ChatPublicKey;
    }
  | {
      id: string;
      privateKey: CryptoKey;
      publicKey: ChatPublicKey;
    };

let databasePromise: Promise<IDBDatabase> | null = null;
const devicePromises = new Map<string, Promise<ChatDeviceHandle>>();

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Chat key storage failed.'));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error('Chat key storage failed.'));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('Chat key storage was aborted.'));
  });
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(
      new Error('This browser has no secure local storage for chat keys.'),
    );
  }
  databasePromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Could not open chat key storage.'));
    request.onblocked = () =>
      reject(new Error('Chat key storage is blocked by another tab.'));
  });
  return databasePromise;
}

function isPublicKey(value: unknown): value is ChatPublicKey {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    record.kty === 'EC' &&
    record.crv === 'P-256' &&
    typeof record.x === 'string' &&
    typeof record.y === 'string' &&
    record.x.length > 0 &&
    record.y.length > 0
  );
}

function isUsablePrivateKey(value: unknown): value is CryptoKey {
  if (typeof CryptoKey === 'undefined' || !(value instanceof CryptoKey)) {
    return false;
  }
  const algorithm = value.algorithm as {
    name?: unknown;
    namedCurve?: unknown;
  };
  return (
    value.type === 'private' &&
    algorithm.name === 'ECDH' &&
    algorithm.namedCurve === 'P-256' &&
    value.usages.includes('deriveBits')
  );
}

function isStoredDevice(value: unknown): value is StoredDevice {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  if (typeof record.id !== 'string' || record.id.length === 0) {
    return false;
  }
  if (!isPublicKey(record.publicKey)) {
    return false;
  }
  if (typeof record.privateKeyPkcs8 === 'string') {
    return record.privateKeyPkcs8.length > 0;
  }
  // Legacy records stored the CryptoKey directly. Only trust a real ECDH
  // P-256 private key; otherwise generate and register a fresh device below.
  return isUsablePrivateKey(record.privateKey);
}

async function readStoredDevice(
  userId: string,
): Promise<ChatDeviceHandle | null> {
  const database = await openDatabase();
  const transaction = database.transaction(STORE_NAME, 'readonly');
  const value: unknown = await requestResult(
    transaction.objectStore(STORE_NAME).get(userId),
  );
  if (!isStoredDevice(value)) {
    return null;
  }
  try {
    const privateKey =
      'privateKeyPkcs8' in value
        ? await importDevicePrivateKey(value.privateKeyPkcs8)
        : value.privateKey;
    return { id: value.id, privateKey, publicKey: value.publicKey };
  } catch {
    return null;
  }
}

async function storeDevice(
  userId: string,
  device: StoredDevice,
): Promise<void> {
  const database = await openDatabase();
  const transaction = database.transaction(STORE_NAME, 'readwrite');
  transaction.objectStore(STORE_NAME).put(device, userId);
  await transactionDone(transaction);
}

async function localDevice(userId: string): Promise<ChatDeviceHandle> {
  const stored = await readStoredDevice(userId);
  if (stored !== null) {
    return stored;
  }
  const keys = await generateDeviceKeyPair();
  const device: StoredDevice = {
    id: crypto.randomUUID(),
    privateKeyPkcs8: keys.privateKeyPkcs8,
    publicKey: keys.publicKey,
  };
  await storeDevice(userId, device);
  return {
    id: device.id,
    privateKey: keys.privateKey,
    publicKey: device.publicKey,
  };
}

async function loadAndRegister(userId: string): Promise<ChatDeviceHandle> {
  const device = await localDevice(userId);
  await registerChatDevice({
    id: device.id,
    publicKey: device.publicKey,
  });
  return device;
}

/**
 * Each account gets its own browser device key, stored in IndexedDB. The key
 * bytes stay in this browser and are imported non-extractable for use; only
 * the public JWK is registered with the API and the device id is stable across
 * reloads.
 */
export function ensureChatDevice(userId: string): Promise<ChatDeviceHandle> {
  const cached = devicePromises.get(userId);
  if (cached !== undefined) {
    return cached;
  }
  const pending = loadAndRegister(userId);
  devicePromises.set(userId, pending);
  pending.catch(() => {
    if (devicePromises.get(userId) === pending) {
      devicePromises.delete(userId);
    }
  });
  return pending;
}
