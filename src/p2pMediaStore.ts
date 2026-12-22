// Local on-device IndexedDB storage for Peer-to-Peer media attachments.
// Media bytes NEVER touch the server or cloud database — they live strictly on sender & recipient devices.

import type { MediaPayload } from './types';

const DB_NAME = 'yapoo_p2p_media_v1';
const STORE_MEDIA = 'media_blobs';
const STORE_OUTBOX = 'pending_outbox';
const DB_VERSION = 1;

export interface StoredP2pMedia {
  mediaId: string;
  conversationId: string;
  payload: MediaPayload;
  savedAt: number;
}

export interface PendingP2pTransfer {
  mediaId: string;
  conversationId: string;
  recipientUid: string;
  createdAt: number;
}

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_MEDIA)) {
        const s = db.createObjectStore(STORE_MEDIA, { keyPath: 'mediaId' });
        s.createIndex('conversationId', 'conversationId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_OUTBOX)) {
        const o = db.createObjectStore(STORE_OUTBOX, { keyPath: 'mediaId' });
        o.createIndex('conversationId', 'conversationId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB unavailable'));
  });
}

export async function saveLocalP2pMedia(
  mediaId: string,
  conversationId: string,
  payload: MediaPayload
): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA, 'readwrite');
      tx.objectStore(STORE_MEDIA).put({
        mediaId,
        conversationId,
        payload,
        savedAt: Date.now(),
      } satisfies StoredP2pMedia);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Fallback gracefully if IndexedDB is blocked in private mode
  }
}

export async function getLocalP2pMedia(mediaId: string): Promise<MediaPayload | null> {
  try {
    const db = await openMediaDb();
    const record = await new Promise<StoredP2pMedia | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA, 'readonly');
      const req = tx.objectStore(STORE_MEDIA).get(mediaId);
      req.onsuccess = () => resolve(req.result as StoredP2pMedia | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return record?.payload || null;
  } catch {
    return null;
  }
}

export async function listConversationLocalP2pMedia(
  conversationId: string
): Promise<Map<string, MediaPayload>> {
  const map = new Map<string, MediaPayload>();
  try {
    const db = await openMediaDb();
    const records = await new Promise<StoredP2pMedia[]>((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA, 'readonly');
      const idx = tx.objectStore(STORE_MEDIA).index('conversationId');
      const req = idx.getAll(conversationId);
      req.onsuccess = () => resolve((req.result as StoredP2pMedia[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    for (const r of records) {
      map.set(r.mediaId, r.payload);
    }
  } catch {
    // ignore
  }
  return map;
}

export async function queuePendingP2pTransfer(item: PendingP2pTransfer): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_OUTBOX, 'readwrite');
      tx.objectStore(STORE_OUTBOX).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function removePendingP2pTransfer(mediaId: string): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_OUTBOX, 'readwrite');
      tx.objectStore(STORE_OUTBOX).delete(mediaId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function listPendingP2pTransfers(
  conversationId: string
): Promise<PendingP2pTransfer[]> {
  try {
    const db = await openMediaDb();
    const records = await new Promise<PendingP2pTransfer[]>((resolve, reject) => {
      const tx = db.transaction(STORE_OUTBOX, 'readonly');
      const idx = tx.objectStore(STORE_OUTBOX).index('conversationId');
      const req = idx.getAll(conversationId);
      req.onsuccess = () => resolve((req.result as PendingP2pTransfer[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return records;
  } catch {
    return [];
  }
}
