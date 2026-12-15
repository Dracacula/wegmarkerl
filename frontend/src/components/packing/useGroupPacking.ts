import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useOptionalAuth } from '@/app/AuthContext';
import { ApiError, api } from '@/lib/api';
import { errorMessage } from '@/lib/formatters';
import {
  cacheGroupPackingForOffline,
  cachePackingForOffline,
  getCachedGroupPacking,
  useOnlineStatus,
} from '@/lib/offline';
import type {
  GroupPackingCardDto,
  GroupPackingCategoryDto,
  GroupPackingItemDto,
  PackingListDto,
  PackingShareToggleResponse,
} from '@/lib/types';
import { useToast } from '@/components/ui';
import {
  allGroupItems,
  applyGroupOp,
  mergeGroupCategory,
  mergeGroupItem,
  type GroupPackingOp,
} from './groupPackingModel';
import { cleanPackingName } from './packingModel';
import {
  hasPendingPersonalPackingMutations,
  markPersonalPackingNeedsSync,
  packingQueryKey,
  waitForPersonalPackingIdle,
  type GroupBagDeleteSession,
} from './usePackingList';

export function groupPackingQueryKey(tripId: string) {
  return ['packing-group', tripId] as const;
}

export interface UseGroupPackingOptions {
  enabled?: boolean;
  canDeleteAny?: boolean;
  currentUserId?: string;
  currentUserDisplayName?: string;
  onCategoryIdRemapped?: (requestedId: string, canonicalId: string) => void;
}

class BagDeleteRollbackError extends Error {
  constructor() {
    super('Bag deletion rolled back');
    this.name = 'BagDeleteRollbackError';
  }
}

interface GroupTripQueueState {
  optimisticTail: Promise<void>;
  networkTail: Promise<void>;
  pending: number;
  pendingGlobal: number;
  pendingByItem: Map<string, number>;
  needsSync: boolean;
  failedItemIds: Set<string>;
  failedCategoryIds: Set<string>;
  remappedCategoryIds: Map<string, string>;
  batchBaseline: GroupPackingCardDto | undefined;
  batchBaselineRecorded: boolean;
}

function resolveCategoryId(
  queue: GroupTripQueueState,
  categoryId: string
): string {
  let current = categoryId;
  const visited = new Set<string>();
  while (queue.remappedCategoryIds.has(current) && !visited.has(current)) {
    visited.add(current);
    current = queue.remappedCategoryIds.get(current)!;
  }
  return current;
}

function mergeCategoryPreservingItems(
  card: GroupPackingCardDto,
  serverCategory: GroupPackingCategoryDto,
  requestedId?: string
): GroupPackingCardDto {
  const optimisticItems =
    requestedId && requestedId !== serverCategory.id
      ? (card.categories.find((c) => c.id === requestedId)?.items ?? [])
      : [];
  const merged = mergeGroupCategory(card, serverCategory, requestedId);
  if (optimisticItems.length === 0) {
    return merged;
  }
  const targetIdx = merged.categories.findIndex(
    (c) => c.id === serverCategory.id
  );
  if (targetIdx === -1) {
    return merged;
  }
  const target = merged.categories[targetIdx];
  const existingIds = new Set(target.items.map((item) => item.id));
  const migrated = optimisticItems
    .filter((item) => !existingIds.has(item.id))
    .map((item) => ({ ...item, categoryId: serverCategory.id }));
  if (migrated.length === 0) {
    return merged;
  }
  const nextItems = [...target.items, ...migrated];
  const nextTargetUnclaimed = nextItems.reduce(
    (acc, item) => acc + (item.broughtByUserId === null ? 1 : 0),
    0
  );
  const categories = [...merged.categories];
  categories[targetIdx] = {
    ...target,
    items: nextItems,
    unclaimedCount: nextTargetUnclaimed,
  };
  const unclaimedCount = categories.reduce(
    (acc, cat) => acc + cat.unclaimedCount,
    0
  );
  return { ...merged, categories, unclaimedCount };
}

const groupQueuesByClient = new WeakMap<
  QueryClient,
  Map<string, GroupTripQueueState>
>();

function getGroupTripQueue(
  queryClient: QueryClient,
  tripId: string
): GroupTripQueueState {
  let byTrip = groupQueuesByClient.get(queryClient);
  if (!byTrip) {
    byTrip = new Map();
    groupQueuesByClient.set(queryClient, byTrip);
  }
  let state = byTrip.get(tripId);
  if (!state) {
    state = {
      optimisticTail: Promise.resolve(),
      networkTail: Promise.resolve(),
      pending: 0,
      pendingGlobal: 0,
      pendingByItem: new Map(),
      needsSync: false,
      failedItemIds: new Set(),
      failedCategoryIds: new Set(),
      remappedCategoryIds: new Map(),
      batchBaseline: undefined,
      batchBaselineRecorded: false,
    };
    byTrip.set(tripId, state);
  }
  return state;
}

function enqueueGroupMutation<TResult, TContext = void>(
  queryClient: QueryClient,
  tripId: string,
  options: {
    itemId?: string;
    categoryId?: string;
    markCategoryFailedOnError?: boolean;
    onOptimistic?: () => Promise<TContext> | TContext;
    execute: (context: TContext) => Promise<TResult>;
    onSuccess?: (
      result: TResult,
      context: TContext,
      helpers: {
        needsSync: boolean;
        isLastPendingForItem: boolean;
        requestSync: () => void;
      }
    ) => void;
    onError?: (
      err: unknown,
      context: TContext,
      helpers: {
        isLastPending: boolean;
        restoreBaseline: (fallback?: GroupPackingCardDto) => void;
      }
    ) => void;
  }
): Promise<TResult | undefined> {
  const queue = getGroupTripQueue(queryClient, tripId);
  const key = groupPackingQueryKey(tripId);
  queue.pending += 1;
  if (options.itemId) {
    queue.pendingByItem.set(
      options.itemId,
      (queue.pendingByItem.get(options.itemId) ?? 0) + 1
    );
  } else {
    queue.pendingGlobal += 1;
  }

  let optimisticContext!: TContext;
  const optimisticDone = queue.optimisticTail.then(async () => {
    await queryClient.cancelQueries({ queryKey: key });
    if (!queue.batchBaselineRecorded) {
      queue.batchBaseline = queryClient.getQueryData<GroupPackingCardDto>(key);
      queue.batchBaselineRecorded = true;
    }
    if (options.onOptimistic) {
      optimisticContext = await options.onOptimistic();
    }
  });
  queue.optimisticTail = optimisticDone.then(
    () => undefined,
    () => undefined
  );

  const networkPromise = queue.networkTail
    .then(() => optimisticDone)
    .then(async (): Promise<TResult | undefined> => {
      let skippedAfterFailure = false;
      try {
        const resolvedCategoryId = options.categoryId
          ? resolveCategoryId(queue, options.categoryId)
          : undefined;
        const categoryFailed = Boolean(
          options.categoryId &&
            (queue.failedCategoryIds.has(options.categoryId) ||
              (resolvedCategoryId &&
                queue.failedCategoryIds.has(resolvedCategoryId)))
        );
        if (
          (options.itemId && queue.failedItemIds.has(options.itemId)) ||
          categoryFailed
        ) {
          skippedAfterFailure = true;
          if (options.itemId) {
            queue.failedItemIds.add(options.itemId);
          }
          return undefined;
        }
        const result = await options.execute(optimisticContext);
        const isLastPendingForItem = options.itemId
          ? queue.pendingGlobal === 0 &&
            (queue.pendingByItem.get(options.itemId) ?? 0) === 1
          : queue.pending === 1;
        options.onSuccess?.(result, optimisticContext, {
          get needsSync() {
            return queue.needsSync;
          },
          isLastPendingForItem,
          requestSync: () => {
            queue.needsSync = true;
          },
        });
        return result;
      } catch (err) {
        queue.needsSync = true;
        if (options.itemId) {
          queue.failedItemIds.add(options.itemId);
        }
        if (options.markCategoryFailedOnError && options.categoryId) {
          queue.failedCategoryIds.add(options.categoryId);
          queue.failedCategoryIds.add(
            resolveCategoryId(queue, options.categoryId)
          );
        }
        const isLastPending = queue.pending === 1;
        options.onError?.(err, optimisticContext, {
          isLastPending,
          restoreBaseline: (fallback?: GroupPackingCardDto) => {
            const target = queue.batchBaseline ?? fallback;
            if (target) {
              queryClient.setQueryData<GroupPackingCardDto>(key, target);
            }
          },
        });
        throw err;
      } finally {
        queue.pending -= 1;
        if (options.itemId) {
          const remaining = (queue.pendingByItem.get(options.itemId) ?? 1) - 1;
          if (remaining <= 0) {
            queue.pendingByItem.delete(options.itemId);
          } else {
            queue.pendingByItem.set(options.itemId, remaining);
          }
        } else {
          queue.pendingGlobal = Math.max(0, queue.pendingGlobal - 1);
        }
        if (queue.pending === 0) {
          const baseline = queue.batchBaseline;
          const shouldSync = queue.needsSync;
          queue.needsSync = false;
          queue.failedItemIds.clear();
          queue.failedCategoryIds.clear();
          queue.batchBaseline = undefined;
          queue.batchBaselineRecorded = false;
          if (skippedAfterFailure && shouldSync && baseline) {
            queryClient.setQueryData<GroupPackingCardDto>(key, baseline);
          }
          if (shouldSync) {
            void queryClient.invalidateQueries({ queryKey: key });
          }
        }
      }
    });

  queue.networkTail = networkPromise.then(
    () => undefined,
    () => undefined
  );

  return networkPromise;
}

export function useGroupPacking(
  tripId: string,
  options: UseGroupPackingOptions = {}
) {
  const { enabled = true, canDeleteAny = false } = options;
  const { t } = useTranslation();
  const auth = useOptionalAuth();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const online = useOnlineStatus();

  const currentUserId = options.currentUserId ?? auth?.user?.id ?? '';
  const currentUserDisplayName =
    options.currentUserDisplayName ?? auth?.user?.displayName ?? '';

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const onCategoryIdRemappedRef = useRef(options.onCategoryIdRemapped);
  onCategoryIdRemappedRef.current = options.onCategoryIdRemapped;

  const sharingCategoryIdsRef = useRef<Set<string>>(new Set());
  const [sharingCategoryIds, setSharingCategoryIds] = useState<
    ReadonlySet<string>
  >(() => new Set());

  const groupQuery = useQuery<GroupPackingCardDto>({
    queryKey: groupPackingQueryKey(tripId),
    networkMode: 'always',
    queryFn: async () => {
      if (
        !online ||
        (typeof navigator !== 'undefined' && navigator.onLine === false)
      ) {
        const cached = await getCachedGroupPacking(tripId);
        if (cached) return cached;
        throw new Error('Offline');
      }
      try {
        const fresh = await api.packing.group.get(tripId);
        void cacheGroupPackingForOffline(tripId, fresh).catch(() => {});
        return fresh;
      } catch (err) {
        if (err instanceof ApiError) {
          throw err;
        }
        const cached = await getCachedGroupPacking(tripId);
        if (cached) return cached;
        throw err;
      }
    },
    enabled: Boolean(tripId) && enabled,
  });

  const runCategoryOp = useCallback(
    (
      requestedId: string,
      buildOp: (resolvedId: string) => GroupPackingOp,
      execute: (resolvedId: string) => Promise<GroupPackingCategoryDto>
    ) => {
      const key = groupPackingQueryKey(tripId);
      void enqueueGroupMutation(queryClient, tripId, {
        categoryId: requestedId,
        markCategoryFailedOnError: true,
        onOptimistic: () => {
          const queue = getGroupTripQueue(queryClient, tripId);
          const resolvedId = resolveCategoryId(queue, requestedId);
          const previous = queryClient.getQueryData<GroupPackingCardDto>(key);
          if (previous) {
            queryClient.setQueryData<GroupPackingCardDto>(
              key,
              applyGroupOp(previous, buildOp(resolvedId))
            );
          }
          return { previous };
        },
        execute: async () => {
          const queue = getGroupTripQueue(queryClient, tripId);
          const resolvedId = resolveCategoryId(queue, requestedId);
          const result = await execute(resolvedId);
          return { result, resolvedId };
        },
        onSuccess: (
          { result, resolvedId },
          _ctx,
          { needsSync, isLastPendingForItem, requestSync }
        ) => {
          const queue = getGroupTripQueue(queryClient, tripId);
          if (result && result.id !== resolvedId) {
            queue.remappedCategoryIds.set(resolvedId, result.id);
            if (requestedId !== resolvedId) {
              queue.remappedCategoryIds.set(requestedId, result.id);
            }
            onCategoryIdRemappedRef.current?.(resolvedId, result.id);
            if (requestedId !== resolvedId) {
              onCategoryIdRemappedRef.current?.(requestedId, result.id);
            }
          }
          const latest = queryClient.getQueryData<GroupPackingCardDto>(key);
          if (!latest) {
            requestSync();
            return;
          }
          let next = latest;
          if (result) {
            next = mergeCategoryPreservingItems(latest, result, resolvedId);
            queryClient.setQueryData<GroupPackingCardDto>(key, next);
          }
          if (!needsSync && isLastPendingForItem) {
            void cacheGroupPackingForOffline(tripId, next).catch(() => {});
          }
        },
        onError: (err, { previous }, { isLastPending, restoreBaseline }) => {
          if (isLastPending) {
            restoreBaseline(previous);
          }
          pushToast({ title: errorMessage(err), tone: 'danger' });
        },
      }).catch(() => {});
    },
    [pushToast, queryClient, tripId]
  );

  const runItemOp = useCallback(
    (
      itemId: string,
      opOrBuilder: GroupPackingOp | ((queue: GroupTripQueueState) => GroupPackingOp),
      execute: (queue: GroupTripQueueState) => Promise<GroupPackingItemDto | void>,
      errorHandler?: (err: unknown) => void,
      categoryId?: string
    ) => {
      const key = groupPackingQueryKey(tripId);
      void enqueueGroupMutation(queryClient, tripId, {
        itemId,
        categoryId,
        onOptimistic: () => {
          const queue = getGroupTripQueue(queryClient, tripId);
          const op =
            typeof opOrBuilder === 'function' ? opOrBuilder(queue) : opOrBuilder;
          const previous = queryClient.getQueryData<GroupPackingCardDto>(key);
          if (previous) {
            queryClient.setQueryData<GroupPackingCardDto>(
              key,
              applyGroupOp(previous, op)
            );
          }
          return { previous };
        },
        execute: () => execute(getGroupTripQueue(queryClient, tripId)),
        onSuccess: (result, _ctx, { needsSync, isLastPendingForItem, requestSync }) => {
          const latest = queryClient.getQueryData<GroupPackingCardDto>(key);
          if (!latest) {
            requestSync();
            return;
          }
          let next = latest;
          if (result && isLastPendingForItem) {
            next = mergeGroupItem(latest, result);
            queryClient.setQueryData<GroupPackingCardDto>(key, next);
          }
          if (!needsSync && isLastPendingForItem) {
            void cacheGroupPackingForOffline(tripId, next).catch(() => {});
          }
        },
        onError: (err, { previous }, { isLastPending, restoreBaseline }) => {
          if (isLastPending) {
            restoreBaseline(previous);
          }
          if (errorHandler) {
            errorHandler(err);
          } else {
            pushToast({ title: errorMessage(err), tone: 'danger' });
          }
        },
      }).catch(() => {});
    },
    [pushToast, queryClient, tripId]
  );

  const addCategory = useCallback(
    (name: string, id?: string): string | undefined => {
      const cleaned = cleanPackingName(name);
      if (!cleaned) return undefined;
      const categoryId = id ?? crypto.randomUUID();
      runCategoryOp(
        categoryId,
        (resolvedId) => ({ type: 'putCategory', id: resolvedId, name: cleaned }),
        (resolvedId) => api.packing.group.putCategory(tripId, resolvedId, cleaned)
      );
      return categoryId;
    },
    [runCategoryOp, tripId]
  );

  const renameCategory = useCallback(
    (categoryId: string, name: string) => {
      const cleaned = cleanPackingName(name);
      if (!cleaned) return;
      runCategoryOp(
        categoryId,
        (resolvedId) => ({ type: 'putCategory', id: resolvedId, name: cleaned }),
        (resolvedId) => api.packing.group.putCategory(tripId, resolvedId, cleaned)
      );
    },
    [runCategoryOp, tripId]
  );

  const deleteCategory = useCallback(
    (categoryId: string) => {
      const key = groupPackingQueryKey(tripId);
      void enqueueGroupMutation<
        void,
        {
          previous: GroupPackingCardDto | undefined;
          snapshot: GroupPackingCategoryDto | undefined;
          foundIndex: number;
        }
      >(queryClient, tripId, {
        categoryId,
        onOptimistic: () => {
          const queue = getGroupTripQueue(queryClient, tripId);
          const resolvedId = resolveCategoryId(queue, categoryId);
          const previous = queryClient.getQueryData<GroupPackingCardDto>(key);
          if (!previous) {
            return { previous, snapshot: undefined, foundIndex: -1 };
          }
          const foundIndex = previous.categories.findIndex(
            (cat) => cat.id === resolvedId
          );
          if (foundIndex === -1) {
            return { previous, snapshot: undefined, foundIndex: -1 };
          }
          const snapshot = previous.categories[foundIndex];
          queryClient.setQueryData<GroupPackingCardDto>(
            key,
            applyGroupOp(previous, { type: 'deleteCategory', id: resolvedId })
          );

          pushToast({
            title: t('packing.groupCategoryDeleted', {
              name: snapshot.name,
              count: snapshot.items.length,
            }),
            durationMs: 6000,
            actionLabel: t('app.undo'),
            onAction: () => {
              void enqueueGroupMutation(queryClient, tripId, {
                onOptimistic: () => {
                  const prevBeforeUndo =
                    queryClient.getQueryData<GroupPackingCardDto>(key);
                  const personalList = queryClient.getQueryData<PackingListDto>(
                    packingQueryKey(tripId)
                  );
                  const existingBagIds = personalList
                    ? new Set(personalList.bags.map((b) => b.id))
                    : null;

                  if (prevBeforeUndo) {
                    let restored = applyGroupOp(prevBeforeUndo, {
                      type: 'putCategory',
                      id: snapshot.id,
                      name: snapshot.name,
                      insertAtIndex: foundIndex,
                    });
                    for (let i = 0; i < snapshot.items.length; i += 1) {
                      const item = snapshot.items[i];
                      restored = applyGroupOp(restored, {
                        type: 'putItem',
                        id: item.id,
                        categoryId: snapshot.id,
                        name: item.name,
                        insertAtIndex: i,
                        currentUserId,
                        currentUserDisplayName,
                      });
                      if (item.isBroughtByMe) {
                        restored = applyGroupOp(restored, {
                          type: 'claimItem',
                          id: item.id,
                          currentUserId: item.broughtByUserId ?? currentUserId,
                          currentUserDisplayName:
                            item.broughtByDisplayName ?? currentUserDisplayName,
                        });
                        const bagStillExists =
                          item.bagId !== null &&
                          (existingBagIds ? existingBagIds.has(item.bagId) : true);
                        if (bagStillExists && item.bagId) {
                          restored = applyGroupOp(restored, {
                            type: 'setBag',
                            id: item.id,
                            bagId: item.bagId,
                          });
                        }
                      }
                    }
                    queryClient.setQueryData<GroupPackingCardDto>(key, restored);
                  }
                  return { prevBeforeUndo, existingBagIds };
                },
                execute: async ({ existingBagIds }) => {
                  const restoredCategory = await api.packing.group.putCategory(
                    tripId,
                    snapshot.id,
                    snapshot.name
                  );
                  const restoredItems: GroupPackingItemDto[] = [];
                  for (let i = 0; i < snapshot.items.length; i += 1) {
                    const item = snapshot.items[i];
                    const created = await api.packing.group.putItem(
                      tripId,
                      item.id,
                      {
                        categoryId: restoredCategory.id,
                        name: item.name,
                        insertAtIndex: i,
                      }
                    );
                    if (!item.isBroughtByMe) {
                      restoredItems.push(created);
                      continue;
                    }
                    const bagStillExists =
                      item.bagId !== null &&
                      (existingBagIds ? existingBagIds.has(item.bagId) : true);
                    if (bagStillExists && item.bagId) {
                      try {
                        restoredItems.push(
                          await api.packing.group.patchItem(tripId, item.id, {
                            broughtByMe: true,
                            bagId: item.bagId,
                          })
                        );
                      } catch (err) {
                        if (err instanceof ApiError && err.status === 404) {
                          restoredItems.push(
                            await api.packing.group.patchItem(tripId, item.id, {
                              broughtByMe: true,
                            })
                          );
                        } else {
                          throw err;
                        }
                      }
                    } else {
                      restoredItems.push(
                        await api.packing.group.patchItem(tripId, item.id, {
                          broughtByMe: true,
                        })
                      );
                    }
                  }
                  return { restoredCategory, restoredItems };
                },
                onSuccess: (
                  { restoredCategory, restoredItems },
                  _ctx,
                  { needsSync, isLastPendingForItem, requestSync }
                ) => {
                  const queue = getGroupTripQueue(queryClient, tripId);
                  if (restoredCategory.id !== snapshot.id) {
                    queue.remappedCategoryIds.set(
                      snapshot.id,
                      restoredCategory.id
                    );
                    onCategoryIdRemappedRef.current?.(
                      snapshot.id,
                      restoredCategory.id
                    );
                  }
                  const latest = queryClient.getQueryData<GroupPackingCardDto>(key);
                  if (!latest) {
                    requestSync();
                    return;
                  }
                  let next = mergeCategoryPreservingItems(
                    latest,
                    restoredCategory,
                    snapshot.id
                  );
                  if (isLastPendingForItem) {
                    for (const serverItem of restoredItems) {
                      next = mergeGroupItem(next, serverItem);
                    }
                  } else {
                    requestSync();
                  }
                  queryClient.setQueryData<GroupPackingCardDto>(key, next);
                  if (!needsSync && isLastPendingForItem) {
                    void cacheGroupPackingForOffline(tripId, next).catch(() => {});
                  }
                },
                onError: (
                  err,
                  { prevBeforeUndo },
                  { isLastPending, restoreBaseline }
                ) => {
                  if (isLastPending) {
                    restoreBaseline(prevBeforeUndo);
                  }
                  pushToast({ title: errorMessage(err), tone: 'danger' });
                },
              }).catch(() => {});
            },
          });

          return { previous, snapshot, foundIndex };
        },
        execute: async ({ foundIndex }) => {
          if (foundIndex === -1) return;
          const queue = getGroupTripQueue(queryClient, tripId);
          const resolvedId = resolveCategoryId(queue, categoryId);
          await api.packing.group.deleteCategory(tripId, resolvedId);
        },
        onSuccess: (
          _result,
          { foundIndex },
          { needsSync, isLastPendingForItem, requestSync }
        ) => {
          if (foundIndex === -1) return;
          const latest = queryClient.getQueryData<GroupPackingCardDto>(key);
          if (!latest) {
            requestSync();
            return;
          }
          if (!needsSync && isLastPendingForItem) {
            void cacheGroupPackingForOffline(tripId, latest).catch(() => {});
          }
        },
        onError: (err, { previous }, { isLastPending, restoreBaseline }) => {
          if (isLastPending) {
            restoreBaseline(previous);
          }
          pushToast({ title: errorMessage(err), tone: 'danger' });
        },
      }).catch(() => {});
    },
    [
      currentUserDisplayName,
      currentUserId,
      pushToast,
      queryClient,
      t,
      tripId,
    ]
  );

  const addItem = useCallback(
    (categoryId: string, name: string, id?: string) => {
      const cleaned = cleanPackingName(name);
      if (!cleaned || !categoryId) return;
      const itemId = id ?? crypto.randomUUID();
      runItemOp(
        itemId,
        (queue) => ({
          type: 'putItem',
          id: itemId,
          categoryId: resolveCategoryId(queue, categoryId),
          name: cleaned,
          currentUserId,
          currentUserDisplayName,
        }),
        (queue) => {
          const resolvedCategoryId = resolveCategoryId(queue, categoryId);
          return api.packing.group.putItem(tripId, itemId, {
            categoryId: resolvedCategoryId,
            name: cleaned,
          });
        },
        undefined,
        categoryId
      );
    },
    [currentUserDisplayName, currentUserId, runItemOp, tripId]
  );

  const renameItem = useCallback(
    (id: string, name: string) => {
      const cleaned = cleanPackingName(name);
      if (!cleaned) return;
      runItemOp(
        id,
        { type: 'renameItem', id, name: cleaned },
        () => api.packing.group.patchItem(tripId, id, { name: cleaned })
      );
    },
    [runItemOp, tripId]
  );

  const claimItem = useCallback(
    (id: string) => {
      runItemOp(
        id,
        {
          type: 'claimItem',
          id,
          currentUserId,
          currentUserDisplayName,
        },
        () => api.packing.group.patchItem(tripId, id, { broughtByMe: true }),
        (err) => {
          if (err instanceof ApiError && err.status === 409) {
            const fallback =
              err.message || 'Someone else is already bringing this item.';
            pushToast({
              title: t('packing.groupAlreadyClaimed', {
                defaultValue: fallback,
              }),
              tone: 'danger',
            });
            return;
          }
          pushToast({ title: errorMessage(err), tone: 'danger' });
        }
      );
    },
    [currentUserDisplayName, currentUserId, pushToast, runItemOp, t, tripId]
  );

  const handBackItem = useCallback(
    (id: string, canStillDelete?: boolean) => {
      runItemOp(
        id,
        {
          type: 'handBackItem',
          id,
          canStillDelete: canStillDelete ?? canDeleteAny,
        },
        () => api.packing.group.patchItem(tripId, id, { broughtByMe: false })
      );
    },
    [canDeleteAny, runItemOp, tripId]
  );

  const packItem = useCallback(
    (id: string, bagId: string) => {
      runItemOp(
        id,
        { type: 'setBag', id, bagId },
        () => api.packing.group.patchItem(tripId, id, { bagId })
      );
    },
    [runItemOp, tripId]
  );

  const unpackItem = useCallback(
    (id: string) => {
      runItemOp(
        id,
        { type: 'setBag', id, bagId: null },
        () => api.packing.group.patchItem(tripId, id, { bagId: null })
      );
    },
    [runItemOp, tripId]
  );

  const deleteItem = useCallback(
    (id: string) => {
      const key = groupPackingQueryKey(tripId);
      void enqueueGroupMutation<
        void,
        {
          previous: GroupPackingCardDto | undefined;
          snapshot: GroupPackingItemDto | undefined;
          foundIndex: number;
        }
      >(queryClient, tripId, {
        itemId: id,
        onOptimistic: () => {
          const previous = queryClient.getQueryData<GroupPackingCardDto>(key);
          if (!previous) {
            return { previous, snapshot: undefined, foundIndex: -1 };
          }
          let snapshot: GroupPackingItemDto | undefined;
          let foundIndex = -1;
          for (const category of previous.categories) {
            const idx = category.items.findIndex((item) => item.id === id);
            if (idx !== -1) {
              snapshot = category.items[idx];
              foundIndex = idx;
              break;
            }
          }
          if (!snapshot || foundIndex === -1) {
            return { previous, snapshot: undefined, foundIndex: -1 };
          }
          queryClient.setQueryData<GroupPackingCardDto>(
            key,
            applyGroupOp(previous, { type: 'deleteItem', id })
          );

          const deletedSnapshot = snapshot;
          const deletedIndex = foundIndex;
          pushToast({
            title: t('packing.deleted', { name: deletedSnapshot.name }),
            durationMs: 6000,
            actionLabel: t('app.undo'),
            onAction: () => {
              void enqueueGroupMutation(queryClient, tripId, {
                itemId: deletedSnapshot.id,
                onOptimistic: () => {
                  const prevBeforeUndo =
                    queryClient.getQueryData<GroupPackingCardDto>(key);
                  const personalList = queryClient.getQueryData<PackingListDto>(
                    packingQueryKey(tripId)
                  );
                  const bagStillExists =
                    deletedSnapshot.isBroughtByMe &&
                    deletedSnapshot.bagId !== null &&
                    (personalList
                      ? personalList.bags.some(
                          (b) => b.id === deletedSnapshot.bagId
                        )
                      : true);

                  if (prevBeforeUndo) {
                    let restored = applyGroupOp(prevBeforeUndo, {
                      type: 'putItem',
                      id: deletedSnapshot.id,
                      categoryId: deletedSnapshot.categoryId,
                      name: deletedSnapshot.name,
                      insertAtIndex: deletedIndex,
                      currentUserId,
                      currentUserDisplayName,
                    });
                    if (deletedSnapshot.isBroughtByMe) {
                      restored = applyGroupOp(restored, {
                        type: 'claimItem',
                        id: deletedSnapshot.id,
                        currentUserId:
                          deletedSnapshot.broughtByUserId ?? currentUserId,
                        currentUserDisplayName:
                          deletedSnapshot.broughtByDisplayName ??
                          currentUserDisplayName,
                      });
                      if (bagStillExists && deletedSnapshot.bagId) {
                        restored = applyGroupOp(restored, {
                          type: 'setBag',
                          id: deletedSnapshot.id,
                          bagId: deletedSnapshot.bagId,
                        });
                      }
                    }
                    queryClient.setQueryData<GroupPackingCardDto>(key, restored);
                  }
                  return { prevBeforeUndo, bagStillExists };
                },
                execute: async ({ bagStillExists }) => {
                  const created = await api.packing.group.putItem(
                    tripId,
                    deletedSnapshot.id,
                    {
                      categoryId: deletedSnapshot.categoryId,
                      name: deletedSnapshot.name,
                      insertAtIndex: deletedIndex,
                    }
                  );
                  if (!deletedSnapshot.isBroughtByMe) {
                    return created;
                  }
                  if (bagStillExists && deletedSnapshot.bagId) {
                    try {
                      return await api.packing.group.patchItem(
                        tripId,
                        deletedSnapshot.id,
                        {
                          broughtByMe: true,
                          bagId: deletedSnapshot.bagId,
                        }
                      );
                    } catch (err) {
                      if (err instanceof ApiError && err.status === 404) {
                        return api.packing.group.patchItem(
                          tripId,
                          deletedSnapshot.id,
                          {
                            broughtByMe: true,
                          }
                        );
                      }
                      throw err;
                    }
                  }
                  return api.packing.group.patchItem(
                    tripId,
                    deletedSnapshot.id,
                    {
                      broughtByMe: true,
                    }
                  );
                },
                onSuccess: (
                  serverItem,
                  _ctx,
                  { needsSync, isLastPendingForItem, requestSync }
                ) => {
                  const latest = queryClient.getQueryData<GroupPackingCardDto>(key);
                  if (!latest) {
                    requestSync();
                    return;
                  }
                  let next = latest;
                  if (isLastPendingForItem) {
                    next = mergeGroupItem(latest, serverItem);
                    queryClient.setQueryData<GroupPackingCardDto>(key, next);
                  }
                  if (!needsSync && isLastPendingForItem) {
                    void cacheGroupPackingForOffline(tripId, next).catch(() => {});
                  }
                },
                onError: (
                  err,
                  { prevBeforeUndo },
                  { isLastPending, restoreBaseline }
                ) => {
                  if (isLastPending) {
                    restoreBaseline(prevBeforeUndo);
                  }
                  pushToast({ title: errorMessage(err), tone: 'danger' });
                },
              }).catch(() => {});
            },
          });

          return { previous, snapshot, foundIndex };
        },
        execute: async ({ foundIndex }) => {
          if (foundIndex === -1) return;
          await api.packing.group.deleteItem(tripId, id);
        },
        onSuccess: (
          _result,
          { foundIndex },
          { needsSync, isLastPendingForItem, requestSync }
        ) => {
          if (foundIndex === -1) return;
          const latest = queryClient.getQueryData<GroupPackingCardDto>(key);
          if (!latest) {
            requestSync();
            return;
          }
          if (!needsSync && isLastPendingForItem) {
            void cacheGroupPackingForOffline(tripId, latest).catch(() => {});
          }
        },
        onError: (err, { previous }, { isLastPending, restoreBaseline }) => {
          if (isLastPending) {
            restoreBaseline(previous);
          }
          pushToast({ title: errorMessage(err), tone: 'danger' });
        },
      }).catch(() => {});
    },
    [
      currentUserDisplayName,
      currentUserId,
      pushToast,
      queryClient,
      t,
      tripId,
    ]
  );

  const sharePersonalCategory = useCallback(
    (personalCategoryId: string): Promise<PackingShareToggleResponse | undefined> => {
      if (sharingCategoryIdsRef.current.has(personalCategoryId)) {
        return Promise.resolve(undefined);
      }
      sharingCategoryIdsRef.current.add(personalCategoryId);
      setSharingCategoryIds(new Set(sharingCategoryIdsRef.current));

      const groupKey = groupPackingQueryKey(tripId);
      const personalKey = packingQueryKey(tripId);
      return enqueueGroupMutation<
        PackingShareToggleResponse,
        { categoryName: string }
      >(queryClient, tripId, {
        onOptimistic: async () => {
          await queryClient.cancelQueries({ queryKey: personalKey });
          const personalList =
            queryClient.getQueryData<PackingListDto>(personalKey);
          const categoryName =
            personalList?.categories.find((c) => c.id === personalCategoryId)
              ?.name ?? '';
          return { categoryName };
        },
        execute: async () => {
          await waitForPersonalPackingIdle(queryClient, tripId);
          return api.packing.shareCategory(tripId, personalCategoryId);
        },
        onSuccess: (
          response,
          { categoryName },
          { needsSync, isLastPendingForItem, requestSync }
        ) => {
          if (!hasPendingPersonalPackingMutations(queryClient, tripId)) {
            queryClient.setQueryData<PackingListDto>(personalKey, response.list);
            void cachePackingForOffline(tripId, response.list).catch(() => {});
          } else {
            markPersonalPackingNeedsSync(queryClient, tripId);
          }

          if (isLastPendingForItem) {
            queryClient.setQueryData<GroupPackingCardDto>(groupKey, response.group);
            if (!needsSync) {
              void cacheGroupPackingForOffline(tripId, response.group).catch(
                () => {}
              );
            }
          } else {
            requestSync();
          }

          const resolvedName =
            response.group.categories.find((c) => c.id === personalCategoryId)
              ?.name ?? categoryName;
          pushToast({
            title: t('packing.sharedSuccess', { name: resolvedName }),
          });
        },
        onError: (err) => {
          pushToast({ title: errorMessage(err), tone: 'danger' });
        },
      })
        .catch(() => undefined)
        .finally(() => {
          sharingCategoryIdsRef.current.delete(personalCategoryId);
          if (mountedRef.current) {
            setSharingCategoryIds(new Set(sharingCategoryIdsRef.current));
          }
        });
    },
    [pushToast, queryClient, t, tripId]
  );

  const unshareGroupCategory = useCallback(
    (groupCategoryId: string): Promise<PackingShareToggleResponse | undefined> => {
      if (sharingCategoryIdsRef.current.has(groupCategoryId)) {
        return Promise.resolve(undefined);
      }
      sharingCategoryIdsRef.current.add(groupCategoryId);
      setSharingCategoryIds(new Set(sharingCategoryIdsRef.current));

      const groupKey = groupPackingQueryKey(tripId);
      const personalKey = packingQueryKey(tripId);
      return enqueueGroupMutation<
        PackingShareToggleResponse,
        { categoryName: string }
      >(queryClient, tripId, {
        categoryId: groupCategoryId,
        onOptimistic: async () => {
          await queryClient.cancelQueries({ queryKey: personalKey });
          const queue = getGroupTripQueue(queryClient, tripId);
          const resolvedId = resolveCategoryId(queue, groupCategoryId);
          const groupCard =
            queryClient.getQueryData<GroupPackingCardDto>(groupKey);
          const categoryName =
            groupCard?.categories.find((c) => c.id === resolvedId)?.name ?? '';
          return { categoryName };
        },
        execute: async () => {
          await waitForPersonalPackingIdle(queryClient, tripId);
          const queue = getGroupTripQueue(queryClient, tripId);
          const resolvedId = resolveCategoryId(queue, groupCategoryId);
          return api.packing.group.unshareCategory(tripId, resolvedId);
        },
        onSuccess: (
          response,
          { categoryName },
          { needsSync, isLastPendingForItem, requestSync }
        ) => {
          if (!hasPendingPersonalPackingMutations(queryClient, tripId)) {
            queryClient.setQueryData<PackingListDto>(personalKey, response.list);
            void cachePackingForOffline(tripId, response.list).catch(() => {});
          } else {
            markPersonalPackingNeedsSync(queryClient, tripId);
          }

          if (isLastPendingForItem) {
            queryClient.setQueryData<GroupPackingCardDto>(groupKey, response.group);
            if (!needsSync) {
              void cacheGroupPackingForOffline(tripId, response.group).catch(
                () => {}
              );
            }
          } else {
            requestSync();
          }

          const queue = getGroupTripQueue(queryClient, tripId);
          const resolvedId = resolveCategoryId(queue, groupCategoryId);
          const resolvedName =
            response.list.categories.find((c) => c.id === resolvedId)?.name ??
            categoryName;
          pushToast({
            title: t('packing.unsharedSuccess', { name: resolvedName }),
          });
        },
        onError: (err) => {
          if (err instanceof ApiError && err.status === 409) {
            pushToast({
              title: t('packing.unshareConflict', {
                defaultValue:
                  'Another member is bringing items in this category',
              }),
              tone: 'danger',
            });
            return;
          }
          pushToast({ title: errorMessage(err), tone: 'danger' });
        },
      })
        .catch(() => undefined)
        .finally(() => {
          sharingCategoryIdsRef.current.delete(groupCategoryId);
          if (mountedRef.current) {
            setSharingCategoryIds(new Set(sharingCategoryIdsRef.current));
          }
        });
    },
    [pushToast, queryClient, t, tripId]
  );

  const beginBagDelete = useCallback(
    (bagId: string): GroupBagDeleteSession => {
      const key = groupPackingQueryKey(tripId);
      const queue = getGroupTripQueue(queryClient, tripId);
      const priorNetworkSettled = queue.networkTail;

      let resolveOutcome!: (ok: boolean) => void;
      const outcomePromise = new Promise<boolean>((resolve) => {
        resolveOutcome = resolve;
      });

      let resolveReady!: (info: { affectedGroupItemIds: string[] }) => void;
      const ready = new Promise<{ affectedGroupItemIds: string[] }>((resolve) => {
        resolveReady = resolve;
      });

      let capturedGroupIds: string[] = [];

      void enqueueGroupMutation(queryClient, tripId, {
        onOptimistic: () => {
          const previous = queryClient.getQueryData<GroupPackingCardDto>(key);
          capturedGroupIds = allGroupItems(previous)
            .filter((item) => item.isBroughtByMe && item.bagId === bagId)
            .map((item) => item.id);
          if (previous) {
            const updated = applyGroupOp(previous, { type: 'clearBag', bagId });
            if (updated !== previous) {
              queryClient.setQueryData<GroupPackingCardDto>(key, updated);
            }
          }
          resolveReady({ affectedGroupItemIds: capturedGroupIds });
          return { previous };
        },
        execute: async () => {
          const ok = await outcomePromise;
          if (!ok) {
            throw new BagDeleteRollbackError();
          }
        },
        onSuccess: (_res, _ctx, { needsSync, isLastPendingForItem, requestSync }) => {
          const latest = queryClient.getQueryData<GroupPackingCardDto>(key);
          if (!latest) {
            requestSync();
            return;
          }
          if (!needsSync && isLastPendingForItem) {
            void cacheGroupPackingForOffline(tripId, latest).catch(() => {});
          }
        },
        onError: (err, { previous }, { isLastPending, restoreBaseline }) => {
          if (isLastPending) {
            restoreBaseline(previous);
          }
          if (!(err instanceof BagDeleteRollbackError)) {
            pushToast({ title: errorMessage(err), tone: 'danger' });
          }
        },
      }).catch(() => {});

      const repackAfterUndo = (putBagDone: Promise<void>) => {
        if (capturedGroupIds.length === 0) return;
        const targetIds = new Set(capturedGroupIds);

        void enqueueGroupMutation(queryClient, tripId, {
          onOptimistic: () => {
            const previous = queryClient.getQueryData<GroupPackingCardDto>(key);
            const idsToRepack = previous
              ? allGroupItems(previous)
                  .filter(
                    (item) =>
                      targetIds.has(item.id) &&
                      item.isBroughtByMe &&
                      item.bagId === null
                  )
                  .map((item) => item.id)
              : [...capturedGroupIds];

            if (previous && idsToRepack.length > 0) {
              let optimistic = previous;
              for (const itemId of idsToRepack) {
                optimistic = applyGroupOp(optimistic, {
                  type: 'setBag',
                  id: itemId,
                  bagId,
                });
              }
              queryClient.setQueryData<GroupPackingCardDto>(key, optimistic);
            }
            return { previous, idsToRepack };
          },
          execute: async ({ idsToRepack }) => {
            try {
              await putBagDone;
            } catch {
              throw new BagDeleteRollbackError();
            }
            if (idsToRepack.length === 0) return [] as GroupPackingItemDto[];
            return Promise.all(
              idsToRepack.map((itemId) =>
                api.packing.group.patchItem(tripId, itemId, { bagId })
              )
            );
          },
          onSuccess: (
            serverItems,
            _ctx,
            { needsSync, isLastPendingForItem, requestSync }
          ) => {
            const latest = queryClient.getQueryData<GroupPackingCardDto>(key);
            if (!latest) {
              requestSync();
              return;
            }
            let next = latest;
            if (isLastPendingForItem && serverItems.length > 0) {
              for (const serverItem of serverItems) {
                next = mergeGroupItem(next, serverItem);
              }
              queryClient.setQueryData<GroupPackingCardDto>(key, next);
            }
            if (!needsSync && isLastPendingForItem) {
              void cacheGroupPackingForOffline(tripId, next).catch(() => {});
            }
          },
          onError: (err, { previous }, { isLastPending, restoreBaseline }) => {
            if (isLastPending) {
              restoreBaseline(previous);
            }
            if (!(err instanceof BagDeleteRollbackError)) {
              pushToast({ title: errorMessage(err), tone: 'danger' });
            }
          },
        }).catch(() => {});
      };

      return {
        ready,
        priorNetworkSettled,
        resolveDelete: () => resolveOutcome(true),
        rejectDelete: () => resolveOutcome(false),
        repackAfterUndo,
      };
    },
    [pushToast, queryClient, tripId]
  );

  return {
    groupQuery,
    card: groupQuery.data,
    isLoading: groupQuery.isLoading,
    isError: groupQuery.isError,
    error: groupQuery.error,
    refetch: groupQuery.refetch,
    addCategory,
    renameCategory,
    deleteCategory,
    addItem,
    renameItem,
    claimItem,
    handBackItem,
    packItem,
    unpackItem,
    deleteItem,
    sharePersonalCategory,
    unshareGroupCategory,
    sharingCategoryIds,
    beginBagDelete,
  };
}
