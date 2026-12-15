import type {
  GroupPackingCardDto,
  GroupPackingCategoryDto,
  GroupPackingItemDto,
  PackingListDto,
} from '@/lib/types';
import { bagCount, cleanPackingName } from './packingModel';

export type GroupPackingOp =
  | {
      type: 'putCategory';
      id: string;
      name: string;
      insertAtIndex?: number;
    }
  | { type: 'deleteCategory'; id: string }
  | {
      type: 'putItem';
      id: string;
      categoryId: string;
      name: string;
      insertAtIndex?: number;
      currentUserId: string;
      currentUserDisplayName: string;
    }
  | { type: 'renameItem'; id: string; name: string }
  | {
      type: 'claimItem';
      id: string;
      currentUserId: string;
      currentUserDisplayName: string;
    }
  | { type: 'handBackItem'; id: string; canStillDelete: boolean }
  | { type: 'setBag'; id: string; bagId: string | null }
  | { type: 'deleteItem'; id: string }
  | { type: 'clearBag'; bagId: string };

export function allGroupItems(
  group: GroupPackingCardDto | undefined
): GroupPackingItemDto[] {
  if (!group || !Array.isArray(group.categories)) return [];
  return group.categories.flatMap((category) => category.items);
}

function recountCategory(
  category: GroupPackingCategoryDto
): GroupPackingCategoryDto {
  let unclaimedCount = 0;
  for (const item of category.items) {
    if (item.broughtByUserId === null) {
      unclaimedCount += 1;
    }
  }
  return category.unclaimedCount === unclaimedCount
    ? category
    : { ...category, unclaimedCount };
}

function recount(card: GroupPackingCardDto): GroupPackingCardDto {
  let unclaimedCount = 0;
  const categories = card.categories.map((category) => {
    const next = recountCategory(category);
    unclaimedCount += next.unclaimedCount;
    return next;
  });
  return { ...card, categories, unclaimedCount };
}

export function applyGroupOp(
  card: GroupPackingCardDto,
  op: GroupPackingOp
): GroupPackingCardDto {
  switch (op.type) {
    case 'putCategory': {
      const name = cleanPackingName(op.name);
      if (!name) return card;

      const existingIdx = card.categories.findIndex((c) => c.id === op.id);
      if (existingIdx !== -1) {
        const existing = card.categories[existingIdx];
        if (existing.name === name) return card;
        const categories = [...card.categories];
        categories[existingIdx] = { ...existing, name };
        return { ...card, categories };
      }

      const nextCategory: GroupPackingCategoryDto = {
        id: op.id,
        name,
        sortOrder: 0,
        unclaimedCount: 0,
        canDelete: true,
        items: [],
      };

      if (op.insertAtIndex !== undefined) {
        const idx = Math.max(
          0,
          Math.min(card.categories.length, op.insertAtIndex)
        );
        const categories = [...card.categories];
        categories.splice(idx, 0, nextCategory);
        return recount({
          ...card,
          categories: categories.map((cat, i) => ({ ...cat, sortOrder: i })),
        });
      }

      const nextSort =
        card.categories.length > 0
          ? card.categories[card.categories.length - 1].sortOrder + 1
          : 0;
      return recount({
        ...card,
        categories: [...card.categories, { ...nextCategory, sortOrder: nextSort }],
      });
    }

    case 'deleteCategory': {
      const categories = card.categories.filter((c) => c.id !== op.id);
      if (categories.length === card.categories.length) return card;
      return recount({ ...card, categories });
    }

    case 'putItem': {
      const name = cleanPackingName(op.name);
      if (!name) return card;
      if (allGroupItems(card).some((item) => item.id === op.id)) {
        return card;
      }

      const catIdx = card.categories.findIndex((c) => c.id === op.categoryId);
      if (catIdx === -1) return card;

      const targetCategory = card.categories[catIdx];
      const nextItem: GroupPackingItemDto = {
        id: op.id,
        categoryId: op.categoryId,
        name,
        broughtByUserId: null,
        broughtByDisplayName: null,
        isBroughtByMe: false,
        isPacked: false,
        bagId: null,
        sortOrder: 0,
        canDelete: true,
      };

      let nextItems: GroupPackingItemDto[];
      if (op.insertAtIndex !== undefined) {
        const idx = Math.max(
          0,
          Math.min(targetCategory.items.length, op.insertAtIndex)
        );
        const spliced = [...targetCategory.items];
        spliced.splice(idx, 0, nextItem);
        nextItems = spliced.map((item, i) => ({ ...item, sortOrder: i }));
      } else {
        const nextSort =
          targetCategory.items.length > 0
            ? targetCategory.items[targetCategory.items.length - 1].sortOrder + 1
            : 0;
        nextItems = [...targetCategory.items, { ...nextItem, sortOrder: nextSort }];
      }

      const categories = [...card.categories];
      categories[catIdx] = { ...targetCategory, items: nextItems };
      return recount({ ...card, categories });
    }

    case 'renameItem': {
      const name = cleanPackingName(op.name);
      if (!name) return card;
      let changed = false;
      const categories = card.categories.map((category) => {
        let catChanged = false;
        const items = category.items.map((item) => {
          if (item.id !== op.id) return item;
          catChanged = true;
          changed = true;
          return { ...item, name };
        });
        return catChanged ? { ...category, items } : category;
      });
      return changed ? { ...card, categories } : card;
    }

    case 'claimItem': {
      let changed = false;
      const categories = card.categories.map((category) => {
        let catChanged = false;
        const items = category.items.map((item) => {
          if (item.id !== op.id) return item;
          if (item.broughtByUserId !== null && !item.isBroughtByMe) {
            return item;
          }
          catChanged = true;
          changed = true;
          return {
            ...item,
            broughtByUserId: op.currentUserId,
            broughtByDisplayName: op.currentUserDisplayName,
            isBroughtByMe: true,
            canDelete: true,
          };
        });
        return catChanged ? { ...category, items } : category;
      });
      return changed ? recount({ ...card, categories }) : card;
    }

    case 'handBackItem': {
      let changed = false;
      const categories = card.categories.map((category) => {
        let catChanged = false;
        const items = category.items.map((item) => {
          if (item.id !== op.id) return item;
          if (item.broughtByUserId !== null && !item.isBroughtByMe) {
            return item;
          }
          catChanged = true;
          changed = true;
          return {
            ...item,
            broughtByUserId: null,
            broughtByDisplayName: null,
            isBroughtByMe: false,
            isPacked: false,
            bagId: null,
            canDelete: op.canStillDelete,
          };
        });
        return catChanged ? { ...category, items } : category;
      });
      return changed ? recount({ ...card, categories }) : card;
    }

    case 'setBag': {
      let changed = false;
      const categories = card.categories.map((category) => {
        let catChanged = false;
        const items = category.items.map((item) => {
          if (item.id !== op.id) return item;
          if (!item.isBroughtByMe) return item;
          catChanged = true;
          changed = true;
          return {
            ...item,
            bagId: op.bagId,
            isPacked: op.bagId !== null,
          };
        });
        return catChanged ? { ...category, items } : category;
      });
      return changed ? { ...card, categories } : card;
    }

    case 'deleteItem': {
      let changed = false;
      const categories = card.categories.map((category) => {
        const items = category.items.filter((item) => item.id !== op.id);
        if (items.length === category.items.length) return category;
        changed = true;
        return { ...category, items };
      });
      return changed ? recount({ ...card, categories }) : card;
    }

    case 'clearBag': {
      let changed = false;
      const categories = card.categories.map((category) => {
        let catChanged = false;
        const items = category.items.map((item) => {
          if (!item.isBroughtByMe || item.bagId !== op.bagId) return item;
          catChanged = true;
          changed = true;
          return {
            ...item,
            bagId: null,
            isPacked: false,
          };
        });
        return catChanged ? { ...category, items } : category;
      });
      return changed ? { ...card, categories } : card;
    }
  }
}

export function clearGroupBag(
  card: GroupPackingCardDto,
  bagId: string
): GroupPackingCardDto {
  return applyGroupOp(card, { type: 'clearBag', bagId });
}

export function mergeGroupCategory(
  card: GroupPackingCardDto,
  serverCategory: GroupPackingCategoryDto,
  requestedId?: string
): GroupPackingCardDto {
  if (requestedId && requestedId !== serverCategory.id) {
    const filtered = card.categories.filter((c) => c.id !== requestedId);
    const targetIdx = filtered.findIndex((c) => c.id === serverCategory.id);
    if (targetIdx !== -1) {
      const next = [...filtered];
      next[targetIdx] = {
        ...next[targetIdx],
        name: serverCategory.name,
        sortOrder: serverCategory.sortOrder,
        canDelete: serverCategory.canDelete,
      };
      return recount({ ...card, categories: next });
    }
    return recount({ ...card, categories: [...filtered, serverCategory] });
  }
  const idx = card.categories.findIndex((c) => c.id === serverCategory.id);
  if (idx === -1) return card;
  const existing = card.categories[idx];
  const categories = [...card.categories];
  categories[idx] = {
    ...existing,
    name: serverCategory.name,
    sortOrder: serverCategory.sortOrder,
    canDelete: serverCategory.canDelete,
  };
  return recount({ ...card, categories });
}

export function mergeGroupItem(
  card: GroupPackingCardDto,
  serverItem: GroupPackingItemDto
): GroupPackingCardDto {
  let found = false;
  const categories = card.categories.map((category) => {
    const idx = category.items.findIndex((item) => item.id === serverItem.id);
    if (idx === -1) return category;
    found = true;
    const nextItems = [...category.items];
    nextItems[idx] = serverItem;
    return { ...category, items: nextItems };
  });
  return found ? recount({ ...card, categories }) : card;
}

export function visibleGroupItems(
  items: readonly GroupPackingItemDto[],
  query: string
): GroupPackingItemDto[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...items];
  return items.filter((item) => item.name.toLowerCase().includes(q));
}

function previewRank(item: GroupPackingItemDto): number {
  if (item.broughtByUserId === null) return 0;
  if (item.isBroughtByMe && !item.isPacked) return 1;
  return 2;
}

export function rankGroupPreviewItems(
  items: readonly GroupPackingItemDto[]
): GroupPackingItemDto[] {
  return [...items].sort((a, b) => previewRank(a) - previewRank(b));
}

export function combinePackingTotals(
  list: PackingListDto | undefined,
  group: GroupPackingCardDto | undefined
): { packedCount: number; totalCount: number } {
  let packedCount = list?.packedCount ?? 0;
  let totalCount = list?.totalCount ?? 0;
  for (const item of allGroupItems(group)) {
    if (item.isBroughtByMe) {
      totalCount += 1;
      if (item.isPacked) {
        packedCount += 1;
      }
    }
  }
  return { packedCount, totalCount };
}

export function combineBagCount(
  list: PackingListDto | undefined,
  group: GroupPackingCardDto | undefined,
  bagId: string
): number {
  let count = list ? bagCount(list, bagId) : 0;
  for (const item of allGroupItems(group)) {
    if (item.isBroughtByMe && item.bagId === bagId) {
      count += 1;
    }
  }
  return count;
}
