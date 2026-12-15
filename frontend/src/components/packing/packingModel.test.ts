import { describe, expect, it } from 'vitest';
import type { PackingListDto } from '@/lib/types';
import {
  SWIPE_COMMIT_PX,
  applyOp,
  bagCount,
  hiddenPackedMatches,
  swipeOutcome,
  visibleItems,
} from './packingModel';

function makeList(): PackingListDto {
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
          { id: 'item-1', categoryId: 'cat-1', name: 'Rain jacket', bagId: null, sortOrder: 0 },
          { id: 'item-2', categoryId: 'cat-1', name: 'Wool socks', bagId: 'bag-1', sortOrder: 1 },
          { id: 'item-3', categoryId: 'cat-1', name: 'T-shirt', bagId: 'bag-2', sortOrder: 2 },
        ],
      },
      {
        id: 'cat-2',
        name: 'Tech',
        sortOrder: 1,
        items: [
          { id: 'item-4', categoryId: 'cat-2', name: 'Phone charger', bagId: null, sortOrder: 0 },
        ],
      },
    ],
    packedCount: 2,
    totalCount: 4,
  };
}

describe('packingModel', () => {
  describe('applyOp', () => {
    it('adds a new category and trims/collapses its name', () => {
      const next = applyOp(makeList(), {
        type: 'putCategory',
        id: 'cat-3',
        name: '  First   aid  ',
      });
      expect(next.categories).toHaveLength(3);
      expect(next.categories[2]).toMatchObject({
        id: 'cat-3',
        name: 'First aid',
        items: [],
      });
      expect(next.totalCount).toBe(4);
      expect(next.packedCount).toBe(2);
    });

    it('renames an existing category', () => {
      const next = applyOp(makeList(), {
        type: 'putCategory',
        id: 'cat-1',
        name: 'Clothing',
      });
      expect(next.categories[0].name).toBe('Clothing');
      expect(next.categories).toHaveLength(2);
    });

    it('leaves the list unchanged when putCategory uses an existing normalised name under a new id', () => {
      const base = makeList();
      const next = applyOp(base, {
        type: 'putCategory',
        id: 'cat-dup',
        name: '  clothes ',
      });
      expect(next.categories).toHaveLength(2);
      expect(next.categories.map((c) => c.id)).toEqual(['cat-1', 'cat-2']);
    });

    it('deletes a category and recomputes counts', () => {
      const next = applyOp(makeList(), { type: 'deleteCategory', id: 'cat-1' });
      expect(next.categories.map((c) => c.id)).toEqual(['cat-2']);
      expect(next.totalCount).toBe(1);
      expect(next.packedCount).toBe(0);
    });

    it('packs only unpacked items in a category, leaving items in other bags alone', () => {
      const next = applyOp(makeList(), {
        type: 'packCategory',
        id: 'cat-1',
        bagId: 'bag-1',
      });
      const cat = next.categories[0];
      expect(cat.items[0].bagId).toBe('bag-1');
      expect(cat.items[1].bagId).toBe('bag-1');
      expect(cat.items[2].bagId).toBe('bag-2');
      expect(next.packedCount).toBe(3);
      expect(next.totalCount).toBe(4);
    });

    it('unpacks all items in a category when bagId is null', () => {
      const next = applyOp(makeList(), {
        type: 'packCategory',
        id: 'cat-1',
        bagId: null,
      });
      expect(next.categories[0].items.every((i) => i.bagId === null)).toBe(true);
      expect(next.packedCount).toBe(0);
      expect(next.totalCount).toBe(4);
    });

    it('appends a new item and updates counts', () => {
      const next = applyOp(makeList(), {
        type: 'putItem',
        id: 'item-5',
        categoryId: 'cat-2',
        name: '  Power   bank ',
      });
      expect(next.categories[1].items).toHaveLength(2);
      expect(next.categories[1].items[1]).toMatchObject({
        id: 'item-5',
        categoryId: 'cat-2',
        name: 'Power bank',
        bagId: null,
      });
      expect(next.totalCount).toBe(5);
      expect(next.packedCount).toBe(2);
    });

    it('inserts an item at insertAtIndex and renumbers sortOrder densely', () => {
      const next = applyOp(makeList(), {
        type: 'putItem',
        id: 'item-inserted',
        categoryId: 'cat-1',
        name: 'Scarf',
        insertAtIndex: 1,
        bagId: 'bag-2',
      });
      expect(next.categories[0].items.map((i) => i.id)).toEqual([
        'item-1',
        'item-inserted',
        'item-2',
        'item-3',
      ]);
      expect(next.categories[0].items.map((i) => i.sortOrder)).toEqual([0, 1, 2, 3]);
      expect(next.categories[0].items[1].bagId).toBe('bag-2');
      expect(next.totalCount).toBe(5);
      expect(next.packedCount).toBe(3);
    });

    it('is idempotent when putItem repeats an existing item id', () => {
      const base = makeList();
      const next = applyOp(base, {
        type: 'putItem',
        id: 'item-1',
        categoryId: 'cat-1',
        name: 'Duplicate attempt',
      });
      expect(next.totalCount).toBe(4);
      expect(next.categories[0].items[0].name).toBe('Rain jacket');
    });

    it('patches an item name without touching bagId when bagId is omitted', () => {
      const next = applyOp(makeList(), {
        type: 'patchItem',
        id: 'item-2',
        name: 'Merino socks',
      });
      expect(next.categories[0].items[1].name).toBe('Merino socks');
      expect(next.categories[0].items[1].bagId).toBe('bag-1');
      expect(next.packedCount).toBe(2);
    });

    it('patches an item bagId to pack and to unpack', () => {
      const packed = applyOp(makeList(), {
        type: 'patchItem',
        id: 'item-1',
        bagId: 'bag-2',
      });
      expect(packed.categories[0].items[0].bagId).toBe('bag-2');
      expect(packed.packedCount).toBe(3);

      const unpacked = applyOp(packed, {
        type: 'patchItem',
        id: 'item-1',
        bagId: null,
      });
      expect(unpacked.categories[0].items[0].bagId).toBeNull();
      expect(unpacked.packedCount).toBe(2);
    });

    it('deletes an item and recomputes counts', () => {
      const next = applyOp(makeList(), { type: 'deleteItem', id: 'item-2' });
      expect(next.categories[0].items.map((i) => i.id)).toEqual(['item-1', 'item-3']);
      expect(next.totalCount).toBe(3);
      expect(next.packedCount).toBe(1);
    });

    it('adds and renames bags', () => {
      const added = applyOp(makeList(), {
        type: 'putBag',
        id: 'bag-3',
        name: 'Carry-on',
      });
      expect(added.bags).toHaveLength(3);
      expect(added.bags[2].name).toBe('Carry-on');

      const renamed = applyOp(added, {
        type: 'putBag',
        id: 'bag-3',
        name: 'Hand luggage',
      });
      expect(renamed.bags).toHaveLength(3);
      expect(renamed.bags[2].name).toBe('Hand luggage');
    });

    it('deletes a bag and unpacks its items', () => {
      const next = applyOp(makeList(), { type: 'deleteBag', id: 'bag-2' });
      expect(next.bags.map((b) => b.id)).toEqual(['bag-1']);
      expect(next.categories[0].items[2].bagId).toBeNull();
      expect(next.categories[0].items[1].bagId).toBe('bag-1');
      expect(next.packedCount).toBe(1);
      expect(next.totalCount).toBe(4);
    });

    it('refuses to delete the last remaining bag', () => {
      const oneBag = applyOp(makeList(), { type: 'deleteBag', id: 'bag-2' });
      const attempt = applyOp(oneBag, { type: 'deleteBag', id: 'bag-1' });
      expect(attempt.bags).toHaveLength(1);
      expect(attempt.packedCount).toBe(1);
    });
  });

  describe('visibleItems', () => {
    it('hides packed items unless showPacked is true', () => {
      const cat = makeList().categories[0];
      expect(visibleItems(cat, '', false).map((i) => i.id)).toEqual(['item-1']);
      expect(visibleItems(cat, '', true).map((i) => i.id)).toEqual([
        'item-1',
        'item-2',
        'item-3',
      ]);
    });

    it('filters case-insensitively by substring', () => {
      const cat = makeList().categories[0];
      expect(visibleItems(cat, 'JACK', false).map((i) => i.id)).toEqual(['item-1']);
      expect(visibleItems(cat, 'socks', false)).toEqual([]);
      expect(visibleItems(cat, 'SOCKS', true).map((i) => i.id)).toEqual(['item-2']);
    });
  });

  describe('hiddenPackedMatches', () => {
    it('returns 0 when query is empty or showPacked is true', () => {
      const list = makeList();
      expect(hiddenPackedMatches(list, '', false)).toBe(0);
      expect(hiddenPackedMatches(list, '   ', false)).toBe(0);
      expect(hiddenPackedMatches(list, 'socks', true)).toBe(0);
    });

    it('counts packed items matching the query when packed items are hidden', () => {
      const list = makeList();
      expect(hiddenPackedMatches(list, 'o', false)).toBe(1); // Wool socks (Rain jacket, T-shirt, Phone charger: Phone charger is unpacked)
      expect(hiddenPackedMatches(list, 'shirt', false)).toBe(1);
      expect(hiddenPackedMatches(list, 'charger', false)).toBe(0);
    });
  });

  describe('bagCount', () => {
    it('counts items packed into a specific bag', () => {
      const list = makeList();
      expect(bagCount(list, 'bag-1')).toBe(1);
      expect(bagCount(list, 'bag-2')).toBe(1);
      expect(bagCount(list, 'missing')).toBe(0);
    });
  });

  describe('swipeOutcome', () => {
    it('commits pack past +SWIPE_COMMIT_PX and unpack past -SWIPE_COMMIT_PX', () => {
      expect(SWIPE_COMMIT_PX).toBe(72);
      expect(swipeOutcome(73, false)).toBe('pack');
      expect(swipeOutcome(72, false)).toBe('none');
      expect(swipeOutcome(-73, true)).toBe('unpack');
      expect(swipeOutcome(-72, true)).toBe('none');
      expect(swipeOutcome(-73, false)).toBe('none');
      expect(swipeOutcome(73, true)).toBe('none');
    });
  });
});
