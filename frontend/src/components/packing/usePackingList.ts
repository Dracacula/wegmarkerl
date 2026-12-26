import { useCallback } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ApiError, api } from '@/lib/api';
import { errorMessage } from '@/lib/formatters';
import {
  cachePackingForOffline,
  getCachedPacking,
} from '@/lib/offline';
import { canReachTrips, useCanReachTrips } from '@/lib/connection';
import type { PackingListDto } from '@/lib/types';
import { useToast } from '@/components/ui';
import { applyOp, cleanPackingName, type PackingOp } from './packingModel';

export function packingQueryKey(tripId: string) {
  return ['packing', tripId] as const;
}

export function packingPreviewQueryKey(tripId: string) {
  return ['packing-preview', tripId] as const;
}

export interface FillCategoryPayload {
  id: string;
  name: string;
  items: { id: string; name: string }[];
}

export interface GroupBagDeleteSession {
  ready: Promise<{ affectedGroupItemIds: string[] }>;
  priorNetworkSettled: Promise<void>;
  resolveDelete: () => void;
  rejectDelete: () => void;
  repackAfterUndo: (putBagDone: Promise<void>) => void;
}

interface TripQueueState {
  optimisticTail: Promise<void>;
  networkTail: Promise<void>;
  pending: number;
  needsSync: boolean;
}

const tripQueuesByClient = new WeakMap<QueryClient, Map<string, TripQueueState>>();

function getTripQueue(queryClient: QueryClient, tripId: string): TripQueueState {
  let byTrip = tripQueuesByClient.get(queryClient);
  if (!byTrip) {
    byTrip = new Map();
    tripQueuesByClient.set(queryClient, byTrip);
  }
  let state = byTrip.get(tripId);
  if (!state) {
    state = {
      optimisticTail: Promise.resolve(),
      networkTail: Promise.resolve(),
      pending: 0,
      needsSync: false,
    };
    byTrip.set(tripId, state);
  }
  return state;
}

export async function waitForPersonalPackingIdle(
  queryClient: QueryClient,
  tripId: string
): Promise<void> {
  let queue = tripQueuesByClient.get(queryClient)?.get(tripId);
  while (queue && queue.pending > 0) {
    await queue.networkTail;
    queue = tripQueuesByClient.get(queryClient)?.get(tripId);
  }
}

export function hasPendingPersonalPackingMutations(
  queryClient: QueryClient,
  tripId: string
): boolean {
  const queue = tripQueuesByClient.get(queryClient)?.get(tripId);
  return (queue?.pending ?? 0) > 0;
}

export function markPersonalPackingNeedsSync(
  queryClient: QueryClient,
  tripId: string
): void {
  const queue = tripQueuesByClient.get(queryClient)?.get(tripId);
  if (queue && queue.pending > 0) {
    queue.needsSync = true;
  } else {
    void queryClient.invalidateQueries({ queryKey: packingQueryKey(tripId) });
  }
}

function enqueuePackingMutation<TResult, TContext = void>(
  queryClient: QueryClient,
  tripId: string,
  options: {
    onOptimistic?: () => Promise<TContext> | TContext;
    execute: (context: TContext) => Promise<TResult>;
    onSuccess?: (
      result: TResult,
      context: TContext,
      helpers: { needsSync: boolean; requestSync: () => void }
    ) => void;
    onError?: (err: unknown, context: TContext, isLastPending: boolean) => void;
    invalidatePreviewOnSync?: boolean;
  }
): Promise<TResult> {
  const queue = getTripQueue(queryClient, tripId);
  const key = packingQueryKey(tripId);
  queue.pending += 1;

  let optimisticContext!: TContext;
  const optimisticDone = queue.optimisticTail.then(async () => {
    await queryClient.cancelQueries({ queryKey: key });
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
    .then(async () => {
      try {
        const result = await options.execute(optimisticContext);
        options.onSuccess?.(result, optimisticContext, {
          get needsSync() {
            return queue.needsSync;
          },
          requestSync: () => {
            queue.needsSync = true;
          },
        });
        return result;
      } catch (err) {
        queue.needsSync = true;
        const isLastPending = queue.pending === 1;
        options.onError?.(err, optimisticContext, isLastPending);
        throw err;
      } finally {
        queue.pending -= 1;
        if (queue.pending === 0 && queue.needsSync) {
          queue.needsSync = false;
          void queryClient.invalidateQueries({ queryKey: key });
          if (options.invalidatePreviewOnSync) {
            void queryClient.invalidateQueries({
              queryKey: packingPreviewQueryKey(tripId),
            });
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

export function usePackingFill(tripId: string) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  return useCallback(
    async (categories: FillCategoryPayload[], sourceCount = 1): Promise<void> => {
      const key = packingQueryKey(tripId);
      const previewKey = packingPreviewQueryKey(tripId);

      const res = await enqueuePackingMutation(queryClient, tripId, {
        execute: () => api.packing.importList(tripId, { categories }),
        onSuccess: (imported, _ctx, { needsSync }) => {
          queryClient.setQueryData<PackingListDto>(key, imported.list);
          if (!needsSync) {
            void cachePackingForOffline(tripId, imported.list).catch(() => {});
          }
          void queryClient.invalidateQueries({ queryKey: previewKey });
        },
        onError: (err) => {
          pushToast({ title: errorMessage(err), tone: 'danger' });
        },
        invalidatePreviewOnSync: true,
      });

      const sourceLabel = t('packing.sourceLists', { count: sourceCount });
      pushToast({
        title: t('packing.filled', {
          count: res.addedItemIds.length,
          sourceLabel,
        }),
        durationMs: 6000,
        ...(res.addedItemIds.length > 0 || res.createdCategoryIds.length > 0
          ? {
              actionLabel: t('app.undo'),
              onAction: () => {
                void enqueuePackingMutation(queryClient, tripId, {
                  execute: () =>
                    api.packing.undoImport(tripId, {
                      itemIds: res.addedItemIds,
                      categoryIds: res.createdCategoryIds,
                    }),
                  onSuccess: (undoneList, _ctx, { needsSync }) => {
                    queryClient.setQueryData<PackingListDto>(key, undoneList);
                    if (!needsSync) {
                      void cachePackingForOffline(tripId, undoneList).catch(() => {});
                    }
                    void queryClient.invalidateQueries({ queryKey: previewKey });
                  },
                  onError: (err) => {
                    pushToast({ title: errorMessage(err), tone: 'danger' });
                  },
                  invalidatePreviewOnSync: true,
                }).catch(() => {});
              },
            }
          : {}),
      });
    },
    [pushToast, queryClient, t, tripId]
  );
}

export function usePackingList(tripId: string) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const online = useCanReachTrips();
  const fill = usePackingFill(tripId);

  const query = useQuery<PackingListDto>({
    queryKey: packingQueryKey(tripId),
    networkMode: 'always',
    queryFn: async () => {
      if (!online || !canReachTrips()) {
        const cached = await getCachedPacking(tripId);
        if (cached) return cached;
        throw new Error('Offline');
      }
      try {
        const fresh = await api.packing.get(tripId);
        void cachePackingForOffline(tripId, fresh).catch(() => {});
        return fresh;
      } catch (err) {
        if (err instanceof ApiError) {
          throw err;
        }
        const cached = await getCachedPacking(tripId);
        if (cached) return cached;
        throw err;
      }
    },
    enabled: Boolean(tripId),
  });

  const dispatchApi = useCallback(
    async (op: PackingOp): Promise<unknown> => {
      switch (op.type) {
        case 'putCategory':
          return api.packing.putCategory(tripId, op.id, cleanPackingName(op.name));
        case 'deleteCategory':
          return api.packing.deleteCategory(tripId, op.id);
        case 'packCategory':
          return api.packing.packCategory(tripId, op.id, op.bagId);
        case 'putItem':
          return api.packing.putItem(tripId, op.id, {
            categoryId: op.categoryId,
            name: cleanPackingName(op.name),
            ...(op.insertAtIndex !== undefined ? { insertAtIndex: op.insertAtIndex } : {}),
            ...(op.bagId !== undefined ? { bagId: op.bagId } : {}),
          });
        case 'patchItem': {
          const body: { name?: string; bagId?: string | null } = {};
          if (op.name !== undefined) body.name = cleanPackingName(op.name);
          if ('bagId' in op && op.bagId !== undefined) body.bagId = op.bagId;
          return api.packing.patchItem(tripId, op.id, body);
        }
        case 'deleteItem':
          return api.packing.deleteItem(tripId, op.id);
        case 'putBag':
          return api.packing.putBag(tripId, op.id, cleanPackingName(op.name));
        case 'deleteBag':
          return api.packing.deleteBag(tripId, op.id);
      }
    },
    [tripId]
  );

  const run = useCallback(
    (op: PackingOp) => {
      const key = packingQueryKey(tripId);

      void enqueuePackingMutation(queryClient, tripId, {
        onOptimistic: () => {
          const previous = queryClient.getQueryData<PackingListDto>(key);
          if (previous) {
            queryClient.setQueryData<PackingListDto>(key, applyOp(previous, op));
          }
          return { previous };
        },
        execute: () => dispatchApi(op),
        onSuccess: (result, _ctx, { needsSync, requestSync }) => {
          if (
            op.type === 'putCategory' &&
            result &&
            typeof result === 'object' &&
            'id' in result &&
            result.id !== op.id
          ) {
            requestSync();
            return;
          }
          if (!needsSync) {
            const latest = queryClient.getQueryData<PackingListDto>(key);
            if (latest) {
              void cachePackingForOffline(tripId, latest).catch(() => {});
            }
          }
        },
        onError: (err, { previous }, isLastPending) => {
          if (isLastPending && previous) {
            queryClient.setQueryData<PackingListDto>(key, previous);
          }
          pushToast({ title: errorMessage(err), tone: 'danger' });
        },
      }).catch(() => {});
    },
    [dispatchApi, pushToast, queryClient, tripId]
  );

  const deleteItemWithUndo = useCallback(
    (id: string) => {
      const key = packingQueryKey(tripId);
      const current = queryClient.getQueryData<PackingListDto>(key);
      if (!current) return;

      let foundItem: PackingListDto['categories'][number]['items'][number] | undefined;
      let foundIndex = 0;
      for (const cat of current.categories) {
        const idx = cat.items.findIndex((i) => i.id === id);
        if (idx !== -1) {
          foundItem = cat.items[idx];
          foundIndex = idx;
          break;
        }
      }
      if (!foundItem) return;

      const snapshot = foundItem;
      run({ type: 'deleteItem', id });

      pushToast({
        title: t('packing.deleted', { name: snapshot.name }),
        durationMs: 6000,
        actionLabel: t('app.undo'),
        onAction: () => {
          void enqueuePackingMutation(queryClient, tripId, {
            onOptimistic: () => {
              const previous = queryClient.getQueryData<PackingListDto>(key);
              const bagStillExists =
                snapshot.bagId !== null &&
                Boolean(previous?.bags.some((b) => b.id === snapshot.bagId));
              const restoreOp: PackingOp = {
                type: 'putItem',
                id: snapshot.id,
                categoryId: snapshot.categoryId,
                name: snapshot.name,
                insertAtIndex: foundIndex,
                bagId: bagStillExists ? snapshot.bagId : null,
              };
              if (previous) {
                queryClient.setQueryData<PackingListDto>(key, applyOp(previous, restoreOp));
              }
              return { previous, restoreOp };
            },
            execute: ({ restoreOp }) => dispatchApi(restoreOp),
            onSuccess: (_result, _ctx, { needsSync }) => {
              if (!needsSync) {
                const latest = queryClient.getQueryData<PackingListDto>(key);
                if (latest) {
                  void cachePackingForOffline(tripId, latest).catch(() => {});
                }
              }
            },
            onError: (err, { previous }, isLastPending) => {
              if (isLastPending && previous) {
                queryClient.setQueryData<PackingListDto>(key, previous);
              }
              pushToast({ title: errorMessage(err), tone: 'danger' });
            },
          }).catch(() => {});
        },
      });
    },
    [dispatchApi, pushToast, queryClient, run, t, tripId]
  );

  const deleteCategoryWithUndo = useCallback(
    (id: string) => {
      const key = packingQueryKey(tripId);
      const current = queryClient.getQueryData<PackingListDto>(key);
      if (!current) return;

      const catIndex = current.categories.findIndex((c) => c.id === id);
      if (catIndex === -1) return;
      const snapshot = current.categories[catIndex];

      run({ type: 'deleteCategory', id });

      pushToast({
        title: t('packing.deletedCategory', {
          name: snapshot.name,
          count: snapshot.items.length,
        }),
        durationMs: 6000,
        actionLabel: t('app.undo'),
        onAction: () => {
          void enqueuePackingMutation(queryClient, tripId, {
            onOptimistic: () => {
              const latest = queryClient.getQueryData<PackingListDto>(key);
              const existingBagIds = new Set((latest?.bags ?? []).map((b) => b.id));
              return {
                items: snapshot.items.map((item) => ({
                  id: item.id,
                  name: item.name,
                  bagId: item.bagId && existingBagIds.has(item.bagId) ? item.bagId : null,
                })),
              };
            },
            execute: ({ items }) =>
              api.packing.importList(tripId, {
                categories: [
                  {
                    id: snapshot.id,
                    name: snapshot.name,
                    insertAtIndex: catIndex,
                    items,
                  },
                ],
              }),
            onSuccess: (res, _ctx, { needsSync }) => {
              queryClient.setQueryData<PackingListDto>(key, res.list);
              if (!needsSync) {
                void cachePackingForOffline(tripId, res.list).catch(() => {});
              }
              void queryClient.invalidateQueries({
                queryKey: packingPreviewQueryKey(tripId),
              });
            },
            onError: (err) => {
              pushToast({ title: errorMessage(err), tone: 'danger' });
            },
            invalidatePreviewOnSync: true,
          }).catch(() => {});
        },
      });
    },
    [pushToast, queryClient, run, t, tripId]
  );

  const deleteBagWithUndo = useCallback(
    (id: string, beginGroupBagDelete?: (bagId: string) => GroupBagDeleteSession) => {
      const key = packingQueryKey(tripId);
      const current = queryClient.getQueryData<PackingListDto>(key);
      if (!current || current.bags.length <= 1) return;

      const bag = current.bags.find((b) => b.id === id);
      if (!bag) return;

      const groupSession = beginGroupBagDelete?.(id);

      void enqueuePackingMutation(queryClient, tripId, {
        onOptimistic: async () => {
          const previous = queryClient.getQueryData<PackingListDto>(key);
          const liveBag = previous?.bags.find((b) => b.id === id) ?? bag;
          const affectedItems = previous
            ? previous.categories.flatMap((c) =>
                c.items.filter((item) => item.bagId === id)
              )
            : [];
          const affectedIds = new Set(affectedItems.map((item) => item.id));

          if (previous) {
            queryClient.setQueryData<PackingListDto>(
              key,
              applyOp(previous, { type: 'deleteBag', id })
            );
          }

          const groupInfo = groupSession
            ? await groupSession.ready
            : { affectedGroupItemIds: [] };
          const totalUnpacked =
            affectedItems.length + groupInfo.affectedGroupItemIds.length;

          pushToast({
            title: t('packing.bagRemoved', {
              bag: liveBag.name,
              count: totalUnpacked,
            }),
            durationMs: 6000,
            actionLabel: t('app.undo'),
            onAction: () => {
              let resolvePutBag!: () => void;
              let rejectPutBag!: (err: unknown) => void;
              const putBagDone = new Promise<void>((resolve, reject) => {
                resolvePutBag = resolve;
                rejectPutBag = reject;
              });
              putBagDone.catch(() => {});

              groupSession?.repackAfterUndo(putBagDone);

              void enqueuePackingMutation(queryClient, tripId, {
                onOptimistic: () => {
                  const prevBeforeUndo = queryClient.getQueryData<PackingListDto>(key);
                  const itemsToRepack = prevBeforeUndo
                    ? prevBeforeUndo.categories.flatMap((c) =>
                        c.items.filter(
                          (item) => affectedIds.has(item.id) && item.bagId === null
                        )
                      )
                    : affectedItems;

                  if (prevBeforeUndo) {
                    let optimistic = applyOp(prevBeforeUndo, {
                      type: 'putBag',
                      id: liveBag.id,
                      name: liveBag.name,
                    });
                    for (const item of itemsToRepack) {
                      optimistic = applyOp(optimistic, {
                        type: 'patchItem',
                        id: item.id,
                        bagId: liveBag.id,
                      });
                    }
                    queryClient.setQueryData<PackingListDto>(key, optimistic);
                  }
                  return { prevBeforeUndo, itemsToRepack };
                },
                execute: async ({ itemsToRepack }) => {
                  try {
                    await api.packing.putBag(tripId, liveBag.id, liveBag.name);
                    resolvePutBag();
                  } catch (err) {
                    rejectPutBag(err);
                    throw err;
                  }
                  await Promise.all(
                    itemsToRepack.map((item) =>
                      api.packing.patchItem(tripId, item.id, { bagId: liveBag.id })
                    )
                  );
                },
                onSuccess: (_res, _ctx, { needsSync }) => {
                  if (!needsSync) {
                    const latest = queryClient.getQueryData<PackingListDto>(key);
                    if (latest) {
                      void cachePackingForOffline(tripId, latest).catch(() => {});
                    }
                  }
                },
                onError: (err, { prevBeforeUndo }, isLastPending) => {
                  if (isLastPending && prevBeforeUndo) {
                    queryClient.setQueryData<PackingListDto>(key, prevBeforeUndo);
                  }
                  pushToast({ title: errorMessage(err), tone: 'danger' });
                },
              }).catch(() => {});
            },
          });

          return { previous };
        },
        execute: async () => {
          if (groupSession) {
            await groupSession.priorNetworkSettled;
          }
          return api.packing.deleteBag(tripId, id);
        },
        onSuccess: (_res, _ctx, { needsSync }) => {
          groupSession?.resolveDelete();
          if (!needsSync) {
            const latest = queryClient.getQueryData<PackingListDto>(key);
            if (latest) {
              void cachePackingForOffline(tripId, latest).catch(() => {});
            }
          }
        },
        onError: (err, { previous }, isLastPending) => {
          groupSession?.rejectDelete();
          if (isLastPending && previous) {
            queryClient.setQueryData<PackingListDto>(key, previous);
          }
          pushToast({ title: errorMessage(err), tone: 'danger' });
        },
      }).catch(() => {});
    },
    [pushToast, queryClient, t, tripId]
  );

  const packCategoryWithUndo = useCallback(
    (categoryId: string, bagId: string) => {
      const key = packingQueryKey(tripId);
      const current = queryClient.getQueryData<PackingListDto>(key);
      if (!current) return;

      const cat = current.categories.find((c) => c.id === categoryId);
      const bag = current.bags.find((b) => b.id === bagId);
      if (!cat || !bag) return;

      const unpackedIds = cat.items
        .filter((item) => item.bagId === null)
        .map((item) => item.id);
      if (unpackedIds.length === 0) return;
      const unpackedIdSet = new Set(unpackedIds);

      run({ type: 'packCategory', id: categoryId, bagId });

      pushToast({
        title: t('packing.packedCategory', {
          count: unpackedIds.length,
          bag: bag.name,
        }),
        durationMs: 6000,
        actionLabel: t('app.undo'),
        onAction: () => {
          void enqueuePackingMutation(queryClient, tripId, {
            onOptimistic: () => {
              const prevBeforeUndo = queryClient.getQueryData<PackingListDto>(key);
              const idsToUnpack = prevBeforeUndo
                ? prevBeforeUndo.categories.flatMap((c) =>
                    c.items
                      .filter(
                        (item) => unpackedIdSet.has(item.id) && item.bagId === bagId
                      )
                      .map((item) => item.id)
                  )
                : unpackedIds;

              if (prevBeforeUndo) {
                let optimistic = prevBeforeUndo;
                for (const itemId of idsToUnpack) {
                  optimistic = applyOp(optimistic, {
                    type: 'patchItem',
                    id: itemId,
                    bagId: null,
                  });
                }
                queryClient.setQueryData<PackingListDto>(key, optimistic);
              }
              return { prevBeforeUndo, idsToUnpack };
            },
            execute: async ({ idsToUnpack }) => {
              await Promise.all(
                idsToUnpack.map((itemId) =>
                  api.packing.patchItem(tripId, itemId, { bagId: null })
                )
              );
            },
            onSuccess: (_res, _ctx, { needsSync }) => {
              if (!needsSync) {
                const latest = queryClient.getQueryData<PackingListDto>(key);
                if (latest) {
                  void cachePackingForOffline(tripId, latest).catch(() => {});
                }
              }
            },
            onError: (err, { prevBeforeUndo }, isLastPending) => {
              if (isLastPending && prevBeforeUndo) {
                queryClient.setQueryData<PackingListDto>(key, prevBeforeUndo);
              }
              pushToast({ title: errorMessage(err), tone: 'danger' });
            },
          }).catch(() => {});
        },
      });
    },
    [pushToast, queryClient, run, t, tripId]
  );

  return {
    list: query.data,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
    run,
    fill,
    packCategoryWithUndo,
    deleteItemWithUndo,
    deleteCategoryWithUndo,
    deleteBagWithUndo,
  };
}
