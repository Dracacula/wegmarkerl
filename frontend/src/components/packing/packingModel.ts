import type {
  PackingCategoryDto,
  PackingItemDto,
  PackingListDto,
} from '@/lib/types';

export type PackingOp =
  | { type: 'putCategory'; id: string; name: string }
  | { type: 'deleteCategory'; id: string }
  | { type: 'packCategory'; id: string; bagId: string | null }
  | {
      type: 'putItem';
      id: string;
      categoryId: string;
      name: string;
      insertAtIndex?: number;
      bagId?: string | null;
    }
  | { type: 'patchItem'; id: string; name?: string; bagId?: string | null }
  | { type: 'deleteItem'; id: string }
  | { type: 'putBag'; id: string; name: string }
  | { type: 'deleteBag'; id: string };

export const SWIPE_COMMIT_PX = 72;

export function cleanPackingName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

export function normalizePackingName(raw: string): string {
  return cleanPackingName(raw).toUpperCase();
}

function recount(list: PackingListDto): PackingListDto {
  let totalCount = 0;
  let packedCount = 0;
  for (const cat of list.categories) {
    for (const item of cat.items) {
      totalCount += 1;
      if (item.bagId !== null) packedCount += 1;
    }
  }
  return { ...list, packedCount, totalCount };
}

export function applyOp(list: PackingListDto, op: PackingOp): PackingListDto {
  switch (op.type) {
    case 'putCategory': {
      const name = cleanPackingName(op.name);
      if (!name) return list;
      const norm = name.toUpperCase();
      const existingById = list.categories.find((c) => c.id === op.id);
      if (existingById) {
        const conflict = list.categories.some(
          (c) => c.id !== op.id && normalizePackingName(c.name) === norm
        );
        if (conflict) return list;
        return {
          ...list,
          categories: list.categories.map((c) =>
            c.id === op.id ? { ...c, name } : c
          ),
        };
      }
      if (list.categories.some((c) => normalizePackingName(c.name) === norm)) {
        return list;
      }
      const nextSort =
        list.categories.length > 0
          ? list.categories[list.categories.length - 1].sortOrder + 1
          : 0;
      return {
        ...list,
        categories: [
          ...list.categories,
          { id: op.id, name, sortOrder: nextSort, items: [] },
        ],
      };
    }

    case 'deleteCategory': {
      return recount({
        ...list,
        categories: list.categories.filter((c) => c.id !== op.id),
      });
    }

    case 'packCategory': {
      return recount({
        ...list,
        categories: list.categories.map((c) => {
          if (c.id !== op.id) return c;
          return {
            ...c,
            items: c.items.map((item) => {
              if (op.bagId === null) {
                return { ...item, bagId: null };
              }
              return item.bagId === null ? { ...item, bagId: op.bagId } : item;
            }),
          };
        }),
      });
    }

    case 'putItem': {
      const name = cleanPackingName(op.name);
      if (!name) return list;
      for (const c of list.categories) {
        if (c.items.some((item) => item.id === op.id)) {
          return list;
        }
      }
      const hasCategory = list.categories.some((c) => c.id === op.categoryId);
      if (!hasCategory) return list;

      return recount({
        ...list,
        categories: list.categories.map((c) => {
          if (c.id !== op.categoryId) return c;
          const nextItem: PackingItemDto = {
            id: op.id,
            categoryId: op.categoryId,
            name,
            bagId: op.bagId ?? null,
            sortOrder: 0,
          };
          if (op.insertAtIndex !== undefined) {
            const idx = Math.max(0, Math.min(c.items.length, op.insertAtIndex));
            const nextItems = [...c.items];
            nextItems.splice(idx, 0, nextItem);
            return {
              ...c,
              items: nextItems.map((item, i) => ({ ...item, sortOrder: i })),
            };
          }
          const nextSort =
            c.items.length > 0 ? c.items[c.items.length - 1].sortOrder + 1 : 0;
          return {
            ...c,
            items: [...c.items, { ...nextItem, sortOrder: nextSort }],
          };
        }),
      });
    }

    case 'patchItem': {
      const hasBagId = 'bagId' in op && op.bagId !== undefined;
      const cleanedName = op.name !== undefined ? cleanPackingName(op.name) : undefined;
      return recount({
        ...list,
        categories: list.categories.map((c) => ({
          ...c,
          items: c.items.map((item) => {
            if (item.id !== op.id) return item;
            return {
              ...item,
              name: cleanedName ? cleanedName : item.name,
              bagId: hasBagId ? (op.bagId ?? null) : item.bagId,
            };
          }),
        })),
      });
    }

    case 'deleteItem': {
      return recount({
        ...list,
        categories: list.categories.map((c) => ({
          ...c,
          items: c.items.filter((item) => item.id !== op.id),
        })),
      });
    }

    case 'putBag': {
      const name = cleanPackingName(op.name);
      if (!name) return list;
      const exists = list.bags.some((b) => b.id === op.id);
      if (exists) {
        return {
          ...list,
          bags: list.bags.map((b) => (b.id === op.id ? { ...b, name } : b)),
        };
      }
      const nextSort =
        list.bags.length > 0 ? list.bags[list.bags.length - 1].sortOrder + 1 : 0;
      return {
        ...list,
        bags: [...list.bags, { id: op.id, name, sortOrder: nextSort }],
      };
    }

    case 'deleteBag': {
      if (list.bags.length <= 1) return list;
      if (!list.bags.some((b) => b.id === op.id)) return list;
      return recount({
        ...list,
        bags: list.bags.filter((b) => b.id !== op.id),
        categories: list.categories.map((c) => ({
          ...c,
          items: c.items.map((item) =>
            item.bagId === op.id ? { ...item, bagId: null } : item
          ),
        })),
      });
    }
  }
}

export function visibleItems(
  category: PackingCategoryDto,
  query: string,
  showPacked: boolean
): PackingItemDto[] {
  const q = query.trim().toLowerCase();
  return category.items.filter((item) => {
    if (!showPacked && item.bagId !== null) return false;
    if (q && !item.name.toLowerCase().includes(q)) return false;
    return true;
  });
}

export function hiddenPackedMatches(
  list: PackingListDto,
  query: string,
  showPacked: boolean
): number {
  const q = query.trim().toLowerCase();
  if (!q || showPacked) return 0;
  let count = 0;
  for (const cat of list.categories) {
    for (const item of cat.items) {
      if (item.bagId !== null && item.name.toLowerCase().includes(q)) {
        count += 1;
      }
    }
  }
  return count;
}

export function bagCount(list: PackingListDto, bagId: string): number {
  let count = 0;
  for (const cat of list.categories) {
    for (const item of cat.items) {
      if (item.bagId === bagId) count += 1;
    }
  }
  return count;
}

export function swipeOutcome(dx: number, packed: boolean): 'pack' | 'unpack' | 'none' {
  if (!packed && dx > SWIPE_COMMIT_PX) return 'pack';
  if (packed && dx < -SWIPE_COMMIT_PX) return 'unpack';
  return 'none';
}
