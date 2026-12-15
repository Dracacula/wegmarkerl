import { describe, expect, it } from 'vitest';
import type {
  GroupPackingCardDto,
  GroupPackingCategoryDto,
  GroupPackingItemDto,
  PackingListDto,
} from '@/lib/types';
import {
  allGroupItems,
  applyGroupOp,
  clearGroupBag,
  combineBagCount,
  combinePackingTotals,
  mergeGroupCategory,
  mergeGroupItem,
  rankGroupPreviewItems,
  visibleGroupItems,
} from './groupPackingModel';

function makeCard(): GroupPackingCardDto {
  return {
    categories: [
      {
        id: 'gcat-1',
        name: 'Camping gear',
        sortOrder: 0,
        unclaimedCount: 1,
        canDelete: false,
        items: [
          {
            id: 'g-1',
            categoryId: 'gcat-1',
            name: 'Tent',
            broughtByUserId: 'u-me',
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
            name: 'Camp stove',
            broughtByUserId: 'u-me',
            broughtByDisplayName: 'Alex',
            isBroughtByMe: true,
            isPacked: false,
            bagId: null,
            sortOrder: 1,
            canDelete: true,
          },
          {
            id: 'g-3',
            categoryId: 'gcat-1',
            name: 'First-aid kit',
            broughtByUserId: null,
            broughtByDisplayName: null,
            isBroughtByMe: false,
            isPacked: false,
            bagId: null,
            sortOrder: 2,
            canDelete: true,
          },
          {
            id: 'g-4',
            categoryId: 'gcat-1',
            name: 'Rope',
            broughtByUserId: 'u-other',
            broughtByDisplayName: 'Sam',
            isBroughtByMe: false,
            isPacked: true,
            bagId: null,
            sortOrder: 3,
            canDelete: false,
          },
        ],
      },
      {
        id: 'gcat-2',
        name: 'Kitchen',
        sortOrder: 1,
        unclaimedCount: 1,
        canDelete: true,
        items: [
          {
            id: 'g-5',
            categoryId: 'gcat-2',
            name: 'Coffee pot',
            broughtByUserId: 'u-me',
            broughtByDisplayName: 'Alex',
            isBroughtByMe: true,
            isPacked: true,
            bagId: 'bag-2',
            sortOrder: 0,
            canDelete: true,
          },
          {
            id: 'g-6',
            categoryId: 'gcat-2',
            name: 'Spices',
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
    unclaimedCount: 2,
    memberCount: 2,
  };
}

function makePersonalList(): PackingListDto {
  return {
    id: 'list-1',
    bags: [
      { id: 'bag-1', name: 'Suitcase', sortOrder: 0 },
      { id: 'bag-2', name: 'Daypack', sortOrder: 1 },
    ],
    categories: [
      {
        id: 'cat-1',
        name: 'Clothes',
        sortOrder: 0,
        items: [
          { id: 'p-1', categoryId: 'cat-1', name: 'Jacket', bagId: 'bag-1', sortOrder: 0 },
          { id: 'p-2', categoryId: 'cat-1', name: 'Socks', bagId: 'bag-2', sortOrder: 1 },
          { id: 'p-3', categoryId: 'cat-1', name: 'Hat', bagId: null, sortOrder: 2 },
        ],
      },
    ],
    packedCount: 2,
    totalCount: 3,
  };
}

describe('groupPackingModel', () => {
  describe('applyGroupOp', () => {
    it('adds, renames, inserts, and deletes named shared categories', () => {
      const base = makeCard();
      const added = applyGroupOp(base, {
        type: 'putCategory',
        id: 'gcat-3',
        name: '  Games   & Books ',
      });
      expect(added.categories).toHaveLength(3);
      expect(added.categories[2]).toEqual({
        id: 'gcat-3',
        name: 'Games & Books',
        sortOrder: 2,
        unclaimedCount: 0,
        canDelete: true,
        items: [],
      });

      const renamed = applyGroupOp(added, {
        type: 'putCategory',
        id: 'gcat-3',
        name: 'Board games',
      });
      expect(renamed.categories[2].name).toBe('Board games');

      const inserted = applyGroupOp(base, {
        type: 'putCategory',
        id: 'gcat-0',
        name: 'Urgent',
        insertAtIndex: 0,
      });
      expect(inserted.categories.map((c) => c.id)).toEqual([
        'gcat-0',
        'gcat-1',
        'gcat-2',
      ]);
      expect(inserted.categories.map((c) => c.sortOrder)).toEqual([0, 1, 2]);

      const deleted = applyGroupOp(base, {
        type: 'deleteCategory',
        id: 'gcat-2',
      });
      expect(deleted.categories.map((c) => c.id)).toEqual(['gcat-1']);
      expect(deleted.unclaimedCount).toBe(1);

      expect(
        applyGroupOp(base, { type: 'putCategory', id: 'gcat-blank', name: '   ' })
      ).toBe(base);
    });

    it('appends a new unclaimed item to the target category and updates unclaimedCount', () => {
      const next = applyGroupOp(makeCard(), {
        type: 'putItem',
        id: 'g-7',
        categoryId: 'gcat-1',
        name: '  Water   filter  ',
        currentUserId: 'u-me',
        currentUserDisplayName: 'Alex',
      });
      expect(next.categories[0].items).toHaveLength(5);
      expect(next.categories[0].items[4]).toEqual({
        id: 'g-7',
        categoryId: 'gcat-1',
        name: 'Water filter',
        broughtByUserId: null,
        broughtByDisplayName: null,
        isBroughtByMe: false,
        isPacked: false,
        bagId: null,
        sortOrder: 4,
        canDelete: true,
      });
      expect(next.categories[0].unclaimedCount).toBe(2);
      expect(next.unclaimedCount).toBe(3);
    });

    it('inserts an item at insertAtIndex and renumbers sortOrder densely', () => {
      const next = applyGroupOp(makeCard(), {
        type: 'putItem',
        id: 'g-inserted',
        categoryId: 'gcat-1',
        name: 'Matches',
        insertAtIndex: 1,
        currentUserId: 'u-me',
        currentUserDisplayName: 'Alex',
      });
      expect(next.categories[0].items.map((i) => i.id)).toEqual([
        'g-1',
        'g-inserted',
        'g-2',
        'g-3',
        'g-4',
      ]);
      expect(next.categories[0].items.map((i) => i.sortOrder)).toEqual([
        0, 1, 2, 3, 4,
      ]);
      expect(next.unclaimedCount).toBe(3);
    });

    it('ignores blank names, duplicate ids, and unknown categoryIds on putItem', () => {
      const base = makeCard();
      expect(
        applyGroupOp(base, {
          type: 'putItem',
          id: 'g-blank',
          categoryId: 'gcat-1',
          name: '   ',
          currentUserId: 'u-me',
          currentUserDisplayName: 'Alex',
        })
      ).toBe(base);

      expect(
        applyGroupOp(base, {
          type: 'putItem',
          id: 'g-1',
          categoryId: 'gcat-2',
          name: 'Duplicate',
          currentUserId: 'u-me',
          currentUserDisplayName: 'Alex',
        })
      ).toBe(base);

      expect(
        applyGroupOp(base, {
          type: 'putItem',
          id: 'g-unknown-cat',
          categoryId: 'missing',
          name: 'Lantern',
          currentUserId: 'u-me',
          currentUserDisplayName: 'Alex',
        })
      ).toBe(base);
    });

    it('renames an item with cleaned whitespace and ignores blank names', () => {
      const base = makeCard();
      const renamed = applyGroupOp(base, {
        type: 'renameItem',
        id: 'g-3',
        name: '  Travel   first-aid kit ',
      });
      expect(renamed.categories[0].items[2].name).toBe('Travel first-aid kit');
      expect(renamed.unclaimedCount).toBe(2);

      expect(
        applyGroupOp(base, {
          type: 'renameItem',
          id: 'g-3',
          name: '   ',
        })
      ).toBe(base);
    });

    it('claims an unclaimed item and decrements category and card unclaimedCount', () => {
      const next = applyGroupOp(makeCard(), {
        type: 'claimItem',
        id: 'g-3',
        currentUserId: 'u-me',
        currentUserDisplayName: 'Alex',
      });
      expect(next.categories[0].items[2]).toMatchObject({
        id: 'g-3',
        broughtByUserId: 'u-me',
        broughtByDisplayName: 'Alex',
        isBroughtByMe: true,
        isPacked: false,
        bagId: null,
        canDelete: true,
      });
      expect(next.categories[0].unclaimedCount).toBe(0);
      expect(next.unclaimedCount).toBe(1);
    });

    it('refuses to claim an item already claimed by another member', () => {
      const base = makeCard();
      const next = applyGroupOp(base, {
        type: 'claimItem',
        id: 'g-4',
        currentUserId: 'u-me',
        currentUserDisplayName: 'Alex',
      });
      expect(next).toBe(base);
      expect(next.categories[0].items[3].broughtByUserId).toBe('u-other');
    });

    it('hands back a brought item, clearing bagId and isPacked and setting canDelete', () => {
      const next = applyGroupOp(makeCard(), {
        type: 'handBackItem',
        id: 'g-1',
        canStillDelete: false,
      });
      expect(next.categories[0].items[0]).toMatchObject({
        id: 'g-1',
        broughtByUserId: null,
        broughtByDisplayName: null,
        isBroughtByMe: false,
        isPacked: false,
        bagId: null,
        canDelete: false,
      });
      expect(next.categories[0].unclaimedCount).toBe(2);
      expect(next.unclaimedCount).toBe(3);
    });

    it('refuses to hand back an item brought by another member', () => {
      const base = makeCard();
      const next = applyGroupOp(base, {
        type: 'handBackItem',
        id: 'g-4',
        canStillDelete: false,
      });
      expect(next).toBe(base);
    });

    it('packs and unpacks items brought by caller via setBag', () => {
      const packed = applyGroupOp(makeCard(), {
        type: 'setBag',
        id: 'g-2',
        bagId: 'bag-2',
      });
      expect(packed.categories[0].items[1]).toMatchObject({
        bagId: 'bag-2',
        isPacked: true,
      });

      const unpacked = applyGroupOp(packed, {
        type: 'setBag',
        id: 'g-2',
        bagId: null,
      });
      expect(unpacked.categories[0].items[1]).toMatchObject({
        bagId: null,
        isPacked: false,
      });
    });

    it('ignores setBag on unclaimed items or items brought by another member', () => {
      const base = makeCard();
      expect(
        applyGroupOp(base, { type: 'setBag', id: 'g-3', bagId: 'bag-1' })
      ).toBe(base);
      expect(
        applyGroupOp(base, { type: 'setBag', id: 'g-4', bagId: 'bag-1' })
      ).toBe(base);
    });

    it('deletes an item across categories and recomputes unclaimedCount', () => {
      const next = applyGroupOp(makeCard(), { type: 'deleteItem', id: 'g-6' });
      expect(next.categories[1].items.map((i) => i.id)).toEqual(['g-5']);
      expect(next.categories[1].unclaimedCount).toBe(0);
      expect(next.unclaimedCount).toBe(1);
    });

    it('clearBag unpacks caller items across all categories without changing bringer or others', () => {
      const next = applyGroupOp(makeCard(), { type: 'clearBag', bagId: 'bag-1' });
      expect(next.categories[0].items[0]).toMatchObject({
        id: 'g-1',
        broughtByUserId: 'u-me',
        isBroughtByMe: true,
        isPacked: false,
        bagId: null,
      });
      // Item in another bag stays packed
      expect(next.categories[1].items[0]).toMatchObject({
        id: 'g-5',
        bagId: 'bag-2',
        isPacked: true,
      });
      // Other member's packed item stays packed
      expect(next.categories[0].items[3]).toMatchObject({
        id: 'g-4',
        isPacked: true,
        bagId: null,
      });
      expect(next.unclaimedCount).toBe(2);

      expect(clearGroupBag(makeCard(), 'bag-1')).toEqual(next);
    });
  });

  describe('mergeGroupCategory and mergeGroupItem', () => {
    it('merges server category metadata without clobbering optimistic items', () => {
      const base = makeCard();
      const serverCategory: GroupPackingCategoryDto = {
        id: 'gcat-2',
        name: 'Camp kitchen',
        sortOrder: 1,
        unclaimedCount: 0,
        canDelete: false,
        items: [],
      };
      const merged = mergeGroupCategory(base, serverCategory);
      expect(merged.categories[1].name).toBe('Camp kitchen');
      expect(merged.categories[1].canDelete).toBe(false);
      expect(merged.categories[1].items).toHaveLength(2);
    });

    it('replaces an item with server state and recomputes unclaimedCount', () => {
      const base = makeCard();
      const serverItem: GroupPackingItemDto = {
        ...base.categories[0].items[2],
        broughtByUserId: 'u-other',
        broughtByDisplayName: 'Sam',
        isBroughtByMe: false,
      };
      const merged = mergeGroupItem(base, serverItem);
      expect(merged.categories[0].items[2].broughtByDisplayName).toBe('Sam');
      expect(merged.categories[0].unclaimedCount).toBe(0);
      expect(merged.unclaimedCount).toBe(1);
    });
  });

  describe('allGroupItems', () => {
    it('flattens items across all shared categories and handles undefined', () => {
      expect(allGroupItems(undefined)).toEqual([]);
      expect(allGroupItems(makeCard()).map((i) => i.id)).toEqual([
        'g-1',
        'g-2',
        'g-3',
        'g-4',
        'g-5',
        'g-6',
      ]);
    });
  });

  describe('visibleGroupItems', () => {
    it('returns all items including packed when query is empty', () => {
      const items = makeCard().categories[0].items;
      expect(visibleGroupItems(items, '').map((i) => i.id)).toEqual([
        'g-1',
        'g-2',
        'g-3',
        'g-4',
      ]);
      expect(visibleGroupItems(items, '   ').map((i) => i.id)).toEqual([
        'g-1',
        'g-2',
        'g-3',
        'g-4',
      ]);
    });

    it('filters case-insensitively and never hides packed items', () => {
      const items = makeCard().categories[0].items;
      expect(visibleGroupItems(items, 'TENT').map((i) => i.id)).toEqual(['g-1']);
      expect(visibleGroupItems(items, '  ro ').map((i) => i.id)).toEqual(['g-4']);
      expect(visibleGroupItems(items, 'nonexistent')).toEqual([]);
    });
  });

  describe('rankGroupPreviewItems', () => {
    it('orders unclaimed first, then mine unpacked, then rest while preserving relative order without mutating input', () => {
      const input: GroupPackingItemDto[] = [
        {
          id: 'mine-packed-1',
          categoryId: 'gcat-1',
          name: 'Tent',
          broughtByUserId: 'u-me',
          broughtByDisplayName: 'Alex',
          isBroughtByMe: true,
          isPacked: true,
          bagId: 'bag-1',
          sortOrder: 0,
          canDelete: true,
        },
        {
          id: 'other-1',
          categoryId: 'gcat-1',
          name: 'Rope',
          broughtByUserId: 'u-other',
          broughtByDisplayName: 'Sam',
          isBroughtByMe: false,
          isPacked: false,
          bagId: null,
          sortOrder: 1,
          canDelete: false,
        },
        {
          id: 'mine-unpacked-1',
          categoryId: 'gcat-1',
          name: 'Stove',
          broughtByUserId: 'u-me',
          broughtByDisplayName: 'Alex',
          isBroughtByMe: true,
          isPacked: false,
          bagId: null,
          sortOrder: 2,
          canDelete: true,
        },
        {
          id: 'unclaimed-1',
          categoryId: 'gcat-1',
          name: 'First-aid kit',
          broughtByUserId: null,
          broughtByDisplayName: null,
          isBroughtByMe: false,
          isPacked: false,
          bagId: null,
          sortOrder: 3,
          canDelete: true,
        },
        {
          id: 'mine-unpacked-2',
          categoryId: 'gcat-1',
          name: 'Fuel',
          broughtByUserId: 'u-me',
          broughtByDisplayName: 'Alex',
          isBroughtByMe: true,
          isPacked: false,
          bagId: null,
          sortOrder: 4,
          canDelete: true,
        },
        {
          id: 'unclaimed-2',
          categoryId: 'gcat-1',
          name: 'Matches',
          broughtByUserId: null,
          broughtByDisplayName: null,
          isBroughtByMe: false,
          isPacked: false,
          bagId: null,
          sortOrder: 5,
          canDelete: true,
        },
      ];
      const originalOrder = input.map((i) => i.id);

      const ranked = rankGroupPreviewItems(input);

      expect(ranked.map((i) => i.id)).toEqual([
        'unclaimed-1',
        'unclaimed-2',
        'mine-unpacked-1',
        'mine-unpacked-2',
        'mine-packed-1',
        'other-1',
      ]);
      expect(input.map((i) => i.id)).toEqual(originalOrder);
    });
  });

  describe('combinePackingTotals and combineBagCount', () => {
    it('adds caller items across multiple shared categories to packed and total counts', () => {
      const list = makePersonalList(); // 2 packed of 3 total
      const card = makeCard(); // gcat-1: g-1 mine+packed, g-2 mine+unpacked; gcat-2: g-5 mine+packed

      expect(combinePackingTotals(list, card)).toEqual({
        packedCount: 4,
        totalCount: 6,
      });
    });

    it('handles undefined personal list or undefined group card cleanly', () => {
      const list = makePersonalList();
      const card = makeCard();

      expect(combinePackingTotals(undefined, undefined)).toEqual({
        packedCount: 0,
        totalCount: 0,
      });
      expect(combinePackingTotals(list, undefined)).toEqual({
        packedCount: 2,
        totalCount: 3,
      });
      expect(combinePackingTotals(undefined, card)).toEqual({
        packedCount: 2,
        totalCount: 3,
      });
    });

    it('counts personal items plus caller group items across all categories in each bag, excluding other members', () => {
      const list = makePersonalList();
      const base = makeCard();
      const card: GroupPackingCardDto = {
        ...base,
        categories: [
          {
            ...base.categories[0],
            items: [
              ...base.categories[0].items,
              {
                id: 'g-foreign',
                categoryId: 'gcat-1',
                name: 'Lantern',
                broughtByUserId: 'u-other',
                broughtByDisplayName: 'Sam',
                isBroughtByMe: false,
                isPacked: true,
                bagId: 'bag-1',
                sortOrder: 4,
                canDelete: false,
              },
            ],
          },
          base.categories[1],
        ],
      };

      expect(combineBagCount(list, card, 'bag-1')).toBe(2); // p-1 + g-1
      expect(combineBagCount(list, card, 'bag-2')).toBe(2); // p-2 + g-5
      expect(combineBagCount(undefined, card, 'bag-1')).toBe(1);
      expect(combineBagCount(undefined, card, 'bag-2')).toBe(1);
      expect(combineBagCount(list, undefined, 'bag-1')).toBe(1);
      expect(combineBagCount(undefined, undefined, 'bag-1')).toBe(0);
    });
  });
});
