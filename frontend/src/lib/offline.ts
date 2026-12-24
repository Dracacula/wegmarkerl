import { useEffect, useState } from 'react';
import type {
  AuthMeDto,
  GroupPackingCardDto,
  PackingListDto,
  TripDetailDto,
} from './types';
import { keepsTripsOnPhone } from './androidApp';
import { api } from './api';
import { canReachTrips, useInternetStatus } from './connection';
import { clearLastNonAtlasPath } from './sessionKeys';
import { clearWeatherCache } from './weather';

const DB_NAME = 'wegmarkerl-offline-v1';
const DB_VERSION = 2;
const STORE_TRIPS = 'trips';
const STORE_META = 'meta';
const STORE_PACKING = 'packing';
export const OFFLINE_ATTACHMENT_CACHE = 'wegmarkerl-offline-attachments-v1';
const LEGACY_ATTACHMENT_CACHE = 'wegmarkerl-attachments';
const LAST_USER_STORAGE_KEY = 'wegmarkerl-last-user';

export type LastKnownUser = Pick<AuthMeDto, 'id' | 'email' | 'displayName' | 'role'>;

interface OfflineMeta {
  key: string;
  pinnedTripIds: string[];
  lastUpdated: Record<string, string>;
}

interface CachedPackingRecord {
  tripId: string;
  list?: PackingListDto;
  group?: GroupPackingCardDto;
  updatedAt: string;
}

const packingRecordQueues = new Map<string, Promise<void>>();

function serializePackingRecordOp<T>(tripId: string, fn: () => Promise<T>): Promise<T> {
  const prev = packingRecordQueues.get(tripId) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  const tail = next.then(
    () => undefined,
    () => undefined
  );
  packingRecordQueues.set(tripId, tail);
  void tail.finally(() => {
    if (packingRecordQueues.get(tripId) === tail) {
      packingRecordQueues.delete(tripId);
    }
  });
  return next;
}

export function saveLastKnownUser(user: LastKnownUser): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const minimal: LastKnownUser = {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
    };
    localStorage.setItem(LAST_USER_STORAGE_KEY, JSON.stringify(minimal));
  } catch {
    // Storage can be unavailable (private mode, quota); the offline fallback is optional.
  }
}

export function getLastKnownUser(): LastKnownUser | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LAST_USER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LastKnownUser>;
    if (
      typeof parsed?.id === 'string' &&
      typeof parsed?.email === 'string' &&
      typeof parsed?.displayName === 'string' &&
      (parsed?.role === 'Admin' || parsed?.role === 'User')
    ) {
      return {
        id: parsed.id,
        email: parsed.email,
        displayName: parsed.displayName,
        role: parsed.role,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function clearLastKnownUser(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(LAST_USER_STORAGE_KEY);
  } catch {
    // Storage unavailable: nothing to clear.
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_TRIPS)) {
        db.createObjectStore(STORE_TRIPS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_PACKING)) {
        db.createObjectStore(STORE_PACKING, { keyPath: 'tripId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    return await new Promise<T | null>((resolve, reject) => {
      const tx = db!.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

async function idbPut<T>(storeName: string, value: T): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch {
    // IndexedDB can be unavailable (private mode, quota); offline caching is best effort.
  } finally {
    db?.close();
  }
}

async function idbUpdatePackingRecord(
  tripId: string,
  merge: (existing: CachedPackingRecord | null) => CachedPackingRecord
): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_PACKING, 'readwrite');
      const store = tx.objectStore(STORE_PACKING);
      let putDone = false;
      let txComplete = false;
      const maybeResolve = () => {
        if (putDone && txComplete) {
          resolve();
        }
      };

      const getReq = store.get(tripId);
      getReq.onsuccess = () => {
        try {
          const existing =
            (getReq.result as CachedPackingRecord | undefined) ?? null;
          store.put(merge(existing));
          putDone = true;
          maybeResolve();
        } catch (err) {
          reject(err);
        }
      };
      getReq.onerror = () => reject(getReq.error);
      tx.oncomplete = () => {
        txComplete = true;
        maybeResolve();
      };
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch {
    // IndexedDB can be unavailable (private mode, quota); offline caching is best effort.
  } finally {
    db?.close();
  }
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch {
    // IndexedDB unavailable: nothing to delete.
  } finally {
    db?.close();
  }
}

async function getMeta(): Promise<OfflineMeta> {
  const existing = await idbGet<OfflineMeta>(STORE_META, 'pins');
  return existing ?? { key: 'pins', pinnedTripIds: [], lastUpdated: {} };
}

export function collectTripAttachmentUrls(trip: TripDetailDto): string[] {
  const urls = new Set<string>();
  if (trip.coverAttachmentId) {
    urls.add(api.attachments.url(trip.coverAttachmentId));
  }
  for (const att of trip.attachments) {
    if (att.kind !== 'Link') urls.add(api.attachments.url(att.id));
  }
  for (const day of trip.days) {
    for (const stop of day.stops) {
      for (const att of stop.attachments) {
        if (att.kind !== 'Link') urls.add(api.attachments.url(att.id));
      }
    }
  }
  return Array.from(urls);
}

/**
 * Persists a trip and its attachments for offline access ONLY when explicitly pinned
 * (`pin === true`) or when refreshing an already-pinned trip.
 */
export async function cacheTripForOffline(trip: TripDetailDto, pin = false): Promise<void> {
  if (keepsTripsOnPhone()) return;
  const meta = await getMeta();
  const alreadyPinned = meta.pinnedTripIds.includes(trip.id);
  if (!pin && !alreadyPinned) {
    return;
  }

  await idbPut(STORE_TRIPS, trip);
  meta.lastUpdated[trip.id] = new Date().toISOString();
  if (pin && !alreadyPinned) {
    meta.pinnedTripIds.push(trip.id);
  }
  await idbPut(STORE_META, meta);

  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(OFFLINE_ATTACHMENT_CACHE);
      const urls = collectTripAttachmentUrls(trip);
      await Promise.allSettled(
        urls.map(async (url) => {
          const existing = await cache.match(url);
          if (!existing) {
            const res = await fetch(url, { credentials: 'include' });
            if (res.ok) await cache.put(url, res);
          }
        })
      );
    } catch {
      // Cache API unavailable or offline: the trip is still cached without attachments.
    }
  }
}

export async function getCachedTrip(tripId: string): Promise<TripDetailDto | null> {
  return idbGet<TripDetailDto>(STORE_TRIPS, tripId);
}

/**
 * Persists a trip's personal packing list for offline reading ONLY when the trip is pinned.
 * Preserves any cached group packing card on the same trip record.
 */
export async function cachePackingForOffline(
  tripId: string,
  list: PackingListDto
): Promise<void> {
  return serializePackingRecordOp(tripId, async () => {
    if (!(await isTripPinnedOffline(tripId))) {
      return;
    }
    await idbUpdatePackingRecord(tripId, (existing) => ({
      ...existing,
      tripId,
      list,
      updatedAt: new Date().toISOString(),
    }));
  });
}

export async function getCachedPacking(tripId: string): Promise<PackingListDto | null> {
  const record = await idbGet<CachedPackingRecord>(STORE_PACKING, tripId);
  return record?.list ?? null;
}

/**
 * Persists a trip's shared group packing card for offline reading ONLY when the trip is pinned.
 * Preserves any cached personal packing list on the same trip record.
 */
export async function cacheGroupPackingForOffline(
  tripId: string,
  group: GroupPackingCardDto
): Promise<void> {
  return serializePackingRecordOp(tripId, async () => {
    if (!(await isTripPinnedOffline(tripId))) {
      return;
    }
    await idbUpdatePackingRecord(tripId, (existing) => ({
      ...existing,
      tripId,
      group,
      updatedAt: new Date().toISOString(),
    }));
  });
}

export async function getCachedGroupPacking(
  tripId: string
): Promise<GroupPackingCardDto | null> {
  const record = await idbGet<CachedPackingRecord>(STORE_PACKING, tripId);
  const group = record?.group;
  if (!group || !Array.isArray(group.categories)) {
    return null;
  }
  return group;
}

export async function removeCachedTrip(tripId: string): Promise<void> {
  const cachedTrip = await idbGet<TripDetailDto>(STORE_TRIPS, tripId);
  const meta = await getMeta();
  meta.pinnedTripIds = meta.pinnedTripIds.filter((id) => id !== tripId);
  delete meta.lastUpdated[tripId];
  await idbPut(STORE_META, meta);
  await idbDelete(STORE_TRIPS, tripId);
  await serializePackingRecordOp(tripId, () => idbDelete(STORE_PACKING, tripId));

  if (cachedTrip && typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(OFFLINE_ATTACHMENT_CACHE);
      const urls = collectTripAttachmentUrls(cachedTrip);
      await Promise.allSettled(urls.map((url) => cache.delete(url)));
    } catch {
      // Cache API unavailable
    }
  }
}

export async function unpinOfflineTrip(tripId: string): Promise<void> {
  await removeCachedTrip(tripId);
}

export async function isTripPinnedOffline(tripId: string): Promise<boolean> {
  const meta = await getMeta();
  return meta.pinnedTripIds.includes(tripId);
}

export async function clearAllOfflineData(): Promise<void> {
  clearLastKnownUser();
  clearWeatherCache();
  clearLastNonAtlasPath();

  while (packingRecordQueues.size > 0) {
    await Promise.allSettled(Array.from(packingRecordQueues.values()));
  }

  if (typeof indexedDB !== 'undefined') {
    let db: IDBDatabase | null = null;
    try {
      db = await openDb();
      const storeNames = [STORE_TRIPS, STORE_META, STORE_PACKING].filter((name) =>
        db!.objectStoreNames.contains(name)
      );
      if (storeNames.length > 0) {
        await new Promise<void>((resolve, reject) => {
          const tx = db!.transaction(storeNames, 'readwrite');
          for (const name of storeNames) {
            tx.objectStore(name).clear();
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error);
        });
      }
    } catch {
      // Ignore if DB cannot be opened
    } finally {
      db?.close();
    }

    try {
      await new Promise<void>((resolve) => {
        const req = indexedDB.deleteDatabase(DB_NAME);
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
      });
    } catch {
      // Ignore deleteDatabase failures
    }
  }

  if (typeof caches !== 'undefined') {
    await Promise.allSettled([
      caches.delete(OFFLINE_ATTACHMENT_CACHE),
      caches.delete(LEGACY_ATTACHMENT_CACHE),
    ]);
  }
}

async function getCachedAttachment(url: string): Promise<Blob | null> {
  if (!url || typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open(OFFLINE_ATTACHMENT_CACHE);
    const match = await cache.match(url);
    return match ? await match.blob() : null;
  } catch {
    return null;
  }
}

/**
 * Reads an attachment response from the explicit offline attachment cache and returns
 * a blob object URL if present. Caller is responsible for revoking the returned URL.
 */
export async function getCachedAttachmentObjectUrl(url: string): Promise<string | null> {
  const blob = await getCachedAttachment(url);
  return blob ? URL.createObjectURL(blob) : null;
}

/** The file itself, from the offline copy when the trips cannot be reached. */
export async function readAttachment(url: string): Promise<Blob> {
  const stored = canReachTrips() ? null : await getCachedAttachment(url);
  if (stored) return stored;
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) throw new Error(`The file could not be read (${response.status}).`);
  return response.blob();
}

export function useOnlineStatus(): boolean {
  const online = useInternetStatus();
  return online || keepsTripsOnPhone();
}

export function useOfflineAttachmentUrl(url: string | null): string | null {
  const online = useOnlineStatus();
  const [offlineSrc, setOfflineSrc] = useState<string | null>(null);

  useEffect(() => {
    if (online || !url) {
      setOfflineSrc(null);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;

    void getCachedAttachmentObjectUrl(url).then((resolved) => {
      if (cancelled) {
        if (resolved) URL.revokeObjectURL(resolved);
        return;
      }
      objectUrl = resolved;
      setOfflineSrc(resolved);
    });

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [online, url]);

  if (!url) return null;
  return online ? url : offlineSrc ?? url;
}
