import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  OFFLINE_ATTACHMENT_CACHE,
  cacheGroupPackingForOffline,
  cachePackingForOffline,
  cacheTripForOffline,
  clearAllOfflineData,
  clearLastKnownUser,
  collectTripAttachmentUrls,
  getCachedGroupPacking,
  getCachedPacking,
  getCachedTrip,
  getLastKnownUser,
  isTripPinnedOffline,
  removeCachedTrip,
  saveLastKnownUser,
  unpinOfflineTrip,
} from './offline';
import type { GroupPackingCardDto, PackingListDto, TripDetailDto } from './types';

function makeTrip(id = 't1'): TripDetailDto {
  return {
    id,
    title: 'Vienna Weekend',
    description: null,
    startDate: '2026-05-13',
    endDate: '2026-05-15',
    coverAttachmentId: 'att-cover',
    generalNotes: null,
    role: 'Owner',
    rowVersion: 1,
    categories: [],
    members: [],
    attachments: [
      {
        id: 'att-trip-pdf',
        ownerType: 'Trip',
        ownerId: id,
        kind: 'TicketPdf',
        label: 'Rail Pass',
        fileName: 'pass.pdf',
        contentType: 'application/pdf',
        sizeBytes: 1200,
        externalUrl: null,
        bookingCode: 'ABC123',
        createdAt: '2026-05-01T00:00:00Z',
      },
      {
        id: 'att-link',
        ownerType: 'Trip',
        ownerId: id,
        kind: 'Link',
        label: 'Tourism Guide',
        fileName: null,
        contentType: null,
        sizeBytes: null,
        externalUrl: 'https://example.com',
        bookingCode: null,
        createdAt: '2026-05-01T00:00:00Z',
      },
    ],
    days: [
      {
        id: 'd1',
        kind: 'Day',
        date: '2026-05-13',
        title: 'Day 1',
        sortOrder: 0,
        notes: null,
        legs: [],
        stops: [
          {
            id: 's1',
            tripDayId: 'd1',
            categoryId: null,
            sortOrder: 0,
            title: 'Museum',
            startTime: '09:00',
            endTime: '11:00',
            isTimeFixed: false,
            latitude: 48.2,
            longitude: 16.37,
            address: null,
            websiteUrl: null,
            bookingRef: null,
            metadataJson: null,
            notes: null,
            isPrivateNotes: false,
            rowVersion: 1,
            attachments: [
              {
                id: 'att-stop-img',
                ownerType: 'Stop',
                ownerId: 's1',
                kind: 'TicketImage',
                label: 'QR Ticket',
                fileName: 'qr.png',
                contentType: 'image/png',
                sizeBytes: 500,
                externalUrl: null,
                bookingCode: 'QR99',
                createdAt: '2026-05-01T00:00:00Z',
              },
            ],
          },
        ],
      },
    ],
  };
}

function makePackingList(id = 'list-1'): PackingListDto {
  return {
    id,
    bags: [{ id: 'bag-1', name: 'Suitcase', sortOrder: 0 }],
    categories: [
      {
        id: 'cat-1',
        name: 'Clothes',
        sortOrder: 0,
        items: [
          {
            id: 'item-1',
            categoryId: 'cat-1',
            name: 'Rain jacket',
            bagId: null,
            sortOrder: 0,
          },
        ],
      },
    ],
    packedCount: 0,
    totalCount: 1,
  };
}

function makeGroupCard(): GroupPackingCardDto {
  return {
    categories: [
      {
        id: 'gcat-1',
        name: 'Camping gear',
        sortOrder: 0,
        unclaimedCount: 1,
        canDelete: true,
        items: [
          {
            id: 'g-1',
            categoryId: 'gcat-1',
            name: 'Tent',
            broughtByUserId: 'u-1',
            broughtByDisplayName: 'Alex',
            isBroughtByMe: true,
            isPacked: true,
            bagId: 'bag-1',
            sortOrder: 0,
            canDelete: true,
          },
          {
            id: 'g-2',
            categoryId: 'gcat-1',
            name: 'First-aid kit',
            broughtByUserId: null,
            broughtByDisplayName: null,
            isBroughtByMe: false,
            isPacked: false,
            bagId: null,
            sortOrder: 1,
            canDelete: true,
          },
        ],
      },
    ],
    unclaimedCount: 1,
    memberCount: 2,
  };
}

function createMockIndexedDB(initialVersion = 0) {
  const stores = new Map<string, Map<string, unknown>>();
  const keyPaths = new Map<string, string>();
  let currentVersion = initialVersion;
  let deleted = false;

  const makeStore = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const map = stores.get(name)!;
    const keyPath = keyPaths.get(name);
    return {
      get: (key: string) => {
        const req: { result?: unknown; onsuccess?: () => void; onerror?: () => void } = {};
        queueMicrotask(() => {
          req.result = map.get(key);
          req.onsuccess?.();
        });
        return req;
      },
      put: (value: Record<string, unknown>) => {
        const key = String(
          keyPath ? value[keyPath] : value.id ?? value.key ?? value.tripId
        );
        map.set(key, value);
      },
      delete: (key: string) => {
        map.delete(key);
      },
      clear: () => {
        map.clear();
      },
    };
  };

  const db = {
    objectStoreNames: {
      contains: (name: string) => stores.has(name),
    },
    createObjectStore: (name: string, options?: { keyPath?: string }) => {
      if (!stores.has(name)) stores.set(name, new Map());
      if (options?.keyPath) keyPaths.set(name, options.keyPath);
    },
    transaction: (storeNames: string | string[]) => {
      const names = Array.isArray(storeNames) ? storeNames : [storeNames];
      const tx: {
        objectStore: (n: string) => ReturnType<typeof makeStore>;
        oncomplete?: () => void;
        onerror?: () => void;
        onabort?: () => void;
      } = {
        objectStore: (n: string) => makeStore(n),
      };
      for (const n of names) {
        if (!stores.has(n)) {
          throw new Error(`Object store ${n} not found`);
        }
      }
      queueMicrotask(() => {
        tx.oncomplete?.();
      });
      return tx;
    },
    close: vi.fn(),
  };

  const idb = {
    open: (_name: string, version = 1) => {
      const req: {
        result: typeof db;
        onupgradeneeded?: () => void;
        onsuccess?: () => void;
        onerror?: () => void;
      } = { result: db };
      queueMicrotask(() => {
        if (version > currentVersion) {
          currentVersion = version;
          req.onupgradeneeded?.();
        }
        req.onsuccess?.();
      });
      return req;
    },
    deleteDatabase: () => {
      deleted = true;
      currentVersion = 0;
      stores.clear();
      keyPaths.clear();
      const req: { onsuccess?: () => void; onerror?: () => void; onblocked?: () => void } = {};
      queueMicrotask(() => req.onsuccess?.());
      return req;
    },
  };

  return {
    idb,
    stores,
    keyPaths,
    getVersion: () => currentVersion,
    isDeleted: () => deleted,
  };
}

function createMockCaches() {
  const cacheMap = new Map<string, Map<string, Response>>();

  const makeCache = (name: string) => {
    if (!cacheMap.has(name)) cacheMap.set(name, new Map());
    const entries = cacheMap.get(name)!;
    return {
      match: vi.fn(async (url: string) => entries.get(url)),
      put: vi.fn(async (url: string, res: Response) => {
        entries.set(url, res);
      }),
      delete: vi.fn(async (url: string) => entries.delete(url)),
    };
  };

  const mockCaches = {
    open: vi.fn(async (name: string) => makeCache(name)),
    delete: vi.fn(async (name: string) => cacheMap.delete(name)),
  };

  return { mockCaches, cacheMap };
}

describe('offline cache helpers', () => {
  let origIndexedDB: unknown;
  let origCaches: unknown;
  let origFetch: typeof globalThis.fetch;

  beforeEach(() => {
    origIndexedDB = (globalThis as Record<string, unknown>).indexedDB;
    origCaches = (globalThis as Record<string, unknown>).caches;
    origFetch = globalThis.fetch;
    localStorage.clear();
  });

  afterEach(() => {
    (globalThis as Record<string, unknown>).indexedDB = origIndexedDB;
    (globalThis as Record<string, unknown>).caches = origCaches;
    globalThis.fetch = origFetch;
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('collects non-link attachment URLs across trip, cover, and stops', () => {
    const trip = makeTrip();
    const urls = collectTripAttachmentUrls(trip);
    expect(urls).toContain('/api/attachments/att-cover');
    expect(urls).toContain('/api/attachments/att-trip-pdf');
    expect(urls).toContain('/api/attachments/att-stop-img');
    expect(urls).not.toContain('/api/attachments/att-link');
    expect(urls).toHaveLength(3);
  });

  it('does NOT persist unpinned trips or fetch attachments when pin is false', async () => {
    const { idb } = createMockIndexedDB();
    const { mockCaches, cacheMap } = createMockCaches();
    const fetchMock = vi.fn();
    (globalThis as Record<string, unknown>).indexedDB = idb;
    (globalThis as Record<string, unknown>).caches = mockCaches;
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const trip = makeTrip('t-unpinned');
    await cacheTripForOffline(trip, false);

    expect(await getCachedTrip('t-unpinned')).toBeNull();
    expect(await isTripPinnedOffline('t-unpinned')).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(cacheMap.size).toBe(0);
  });

  it('caches trip and attachments when pinned and evicts them on unpin/removeCachedTrip', async () => {
    const { idb } = createMockIndexedDB();
    const { mockCaches, cacheMap } = createMockCaches();
    const fetchMock = vi.fn(async () => new Response('ok', { status: 200 }));
    (globalThis as Record<string, unknown>).indexedDB = idb;
    (globalThis as Record<string, unknown>).caches = mockCaches;
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const trip = makeTrip('t-pinned');
    await cacheTripForOffline(trip, true);

    expect(await getCachedTrip('t-pinned')).toEqual(trip);
    expect(await isTripPinnedOffline('t-pinned')).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const cachedAttachments = cacheMap.get(OFFLINE_ATTACHMENT_CACHE);
    expect(cachedAttachments?.size).toBe(3);

    await unpinOfflineTrip('t-pinned');

    expect(await getCachedTrip('t-pinned')).toBeNull();
    expect(await isTripPinnedOffline('t-pinned')).toBe(false);
    expect(cachedAttachments?.size).toBe(0);

    await cacheTripForOffline(trip, true);
    expect(await getCachedTrip('t-pinned')).toEqual(trip);
    await removeCachedTrip('t-pinned');
    expect(await getCachedTrip('t-pinned')).toBeNull();
    expect(cacheMap.get(OFFLINE_ATTACHMENT_CACHE)?.size).toBe(0);
  });

  it('clearAllOfflineData wipes last-known user, IndexedDB, and both attachment caches', async () => {
    const { idb, isDeleted } = createMockIndexedDB();
    const { mockCaches, cacheMap } = createMockCaches();
    const fetchMock = vi.fn(async () => new Response('ok', { status: 200 }));
    (globalThis as Record<string, unknown>).indexedDB = idb;
    (globalThis as Record<string, unknown>).caches = mockCaches;
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    saveLastKnownUser({
      id: 'u1',
      email: 'a@example.com',
      displayName: 'Alex',
      role: 'User',
    });
    expect(getLastKnownUser()?.id).toBe('u1');
    window.localStorage.setItem('wegmarkerl-weather-cache-v1', '{"k":{"savedAt":1,"data":{}}}');
    window.localStorage.setItem('wegmarkerl-theme', 'dark');
    window.sessionStorage.setItem('wegmarkerl.lastNonAtlasPath', '/trips/secret');

    await cacheTripForOffline(makeTrip('t1'), true);
    cacheMap.set('wegmarkerl-attachments', new Map([['/api/attachments/legacy', new Response('x')]]));

    await clearAllOfflineData();

    expect(getLastKnownUser()).toBeNull();
    expect(window.localStorage.getItem('wegmarkerl-weather-cache-v1')).toBeNull();
    expect(window.sessionStorage.getItem('wegmarkerl.lastNonAtlasPath')).toBeNull();
    // Pure UI preferences are not user-identifying and survive.
    expect(window.localStorage.getItem('wegmarkerl-theme')).toBe('dark');
    window.localStorage.removeItem('wegmarkerl-theme');
    expect(isDeleted()).toBe(true);
    expect(mockCaches.delete).toHaveBeenCalledWith(OFFLINE_ATTACHMENT_CACHE);
    expect(mockCaches.delete).toHaveBeenCalledWith('wegmarkerl-attachments');
    expect(cacheMap.size).toBe(0);

    clearLastKnownUser();
  });

  it('upgrades a v1 database with a pinned trip to v2 while preserving existing data and adding the packing store', async () => {
    const { idb, stores, keyPaths, getVersion } = createMockIndexedDB(1);
    const existingTrip = makeTrip('t-v1');
    stores.set('trips', new Map([['t-v1', existingTrip]]));
    stores.set(
      'meta',
      new Map([
        [
          'pins',
          {
            key: 'pins',
            pinnedTripIds: ['t-v1'],
            lastUpdated: { 't-v1': '2026-05-01T00:00:00Z' },
          },
        ],
      ])
    );
    keyPaths.set('trips', 'id');
    keyPaths.set('meta', 'key');
    (globalThis as Record<string, unknown>).indexedDB = idb;

    expect(await getCachedTrip('t-v1')).toEqual(existingTrip);
    expect(await isTripPinnedOffline('t-v1')).toBe(true);
    expect(getVersion()).toBe(2);
    expect(stores.has('packing')).toBe(true);
    expect(keyPaths.get('packing')).toBe('tripId');
  });

  it('caches packing lists only for pinned trips and evicts them on unpin, removeCachedTrip, and clearAllOfflineData', async () => {
    const { idb } = createMockIndexedDB();
    const { mockCaches } = createMockCaches();
    const fetchMock = vi.fn(async () => new Response('ok', { status: 200 }));
    (globalThis as Record<string, unknown>).indexedDB = idb;
    (globalThis as Record<string, unknown>).caches = mockCaches;
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const list = makePackingList();

    // Unpinned trip: no-op
    await cachePackingForOffline('t-unpinned', list);
    expect(await getCachedPacking('t-unpinned')).toBeNull();

    // Pinned trip: stores and reads back
    await cacheTripForOffline(makeTrip('t-pinned'), true);
    await cachePackingForOffline('t-pinned', list);
    expect(await getCachedPacking('t-pinned')).toEqual(list);

    // Unpinning removes packing copy too
    await unpinOfflineTrip('t-pinned');
    expect(await getCachedPacking('t-pinned')).toBeNull();

    // Re-pin and test clearAllOfflineData
    await cacheTripForOffline(makeTrip('t-pinned'), true);
    await cachePackingForOffline('t-pinned', list);
    expect(await getCachedPacking('t-pinned')).toEqual(list);

    await clearAllOfflineData();
    expect(await getCachedPacking('t-pinned')).toBeNull();
  });

  it('caches group packing only for pinned trips, preserves both list and group without overwriting, and deletes both on removeCachedTrip', async () => {
    const { idb } = createMockIndexedDB();
    const { mockCaches } = createMockCaches();
    const fetchMock = vi.fn(async () => new Response('ok', { status: 200 }));
    (globalThis as Record<string, unknown>).indexedDB = idb;
    (globalThis as Record<string, unknown>).caches = mockCaches;
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const list = makePackingList();
    const updatedList: PackingListDto = { ...list, packedCount: 1 };
    const group = makeGroupCard();
    const updatedGroup: GroupPackingCardDto = {
      ...group,
      unclaimedCount: 0,
    };

    // Unpinned trip: neither list nor group is cached
    await cacheGroupPackingForOffline('t-unpinned', group);
    expect(await getCachedGroupPacking('t-unpinned')).toBeNull();

    // Pinned trip: caching group BEFORE list works and does not fail
    await cacheTripForOffline(makeTrip('t-group-first'), true);
    await cacheGroupPackingForOffline('t-group-first', group);
    expect(await getCachedGroupPacking('t-group-first')).toEqual(group);
    expect(await getCachedPacking('t-group-first')).toBeNull();

    // Caching personal list preserves the existing group card
    await cachePackingForOffline('t-group-first', list);
    expect(await getCachedPacking('t-group-first')).toEqual(list);
    expect(await getCachedGroupPacking('t-group-first')).toEqual(group);

    // Updating group card preserves the existing personal list
    await cacheGroupPackingForOffline('t-group-first', updatedGroup);
    expect(await getCachedPacking('t-group-first')).toEqual(list);
    expect(await getCachedGroupPacking('t-group-first')).toEqual(updatedGroup);

    // Updating personal list again still preserves updated group card
    await cachePackingForOffline('t-group-first', updatedList);
    expect(await getCachedPacking('t-group-first')).toEqual(updatedList);
    expect(await getCachedGroupPacking('t-group-first')).toEqual(updatedGroup);

    // Concurrent writes for list and group preserve both fields
    await cacheTripForOffline(makeTrip('t-concurrent'), true);
    await Promise.all([
      cachePackingForOffline('t-concurrent', list),
      cacheGroupPackingForOffline('t-concurrent', group),
    ]);
    expect(await getCachedPacking('t-concurrent')).toEqual(list);
    expect(await getCachedGroupPacking('t-concurrent')).toEqual(group);

    // removeCachedTrip deletes both personal list and group card
    await removeCachedTrip('t-group-first');
    expect(await getCachedPacking('t-group-first')).toBeNull();
    expect(await getCachedGroupPacking('t-group-first')).toBeNull();
  });

  it('defensively returns null when an old cached group record lacks categories', async () => {
    const { idb } = createMockIndexedDB();
    const { mockCaches } = createMockCaches();
    const fetchMock = vi.fn(async () => new Response('ok', { status: 200 }));
    (globalThis as Record<string, unknown>).indexedDB = idb;
    (globalThis as Record<string, unknown>).caches = mockCaches;
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await cacheTripForOffline(makeTrip('t-legacy'), true);
    const legacyGroup = {
      items: [],
      unclaimedCount: 0,
      memberCount: 2,
    } as unknown as GroupPackingCardDto;
    await cacheGroupPackingForOffline('t-legacy', legacyGroup);

    expect(await getCachedGroupPacking('t-legacy')).toBeNull();
  });
});
