import { CHAPTER_LIMITS, ELEMENT_LIMITS } from '../config/stage';
import type { ChecklistItem, JournalDocumentV2, JournalElement, JournalPageDocV2 } from './chapterTypes';
import { createClientId } from './elementDefaults';
import { clampMove } from './geometry';
import { mergeFields, mergeKeyed, mergeOrder, mergeSet, pick, sameValue, type Preferred, type Sides } from './threeWay';

export { reuseUnchanged } from './threeWay';

interface Placed {
  pageId: string;
  element: JournalElement;
}

interface Version {
  pages: ReadonlyMap<string, JournalPageDocV2>;
  items: ReadonlyMap<string, Placed>;
}

const PLACE = ['pageId', 'x', 'y', 'w', 'h', 'rotation', 'slotId'];
/** The markers keep an old private note off share links and out of a shared chapter, so they must never part from their text. */
const TEXT = ['text', 'legacyNote', 'legacyNoteEdited'];
const DAY = ['kind', 'dayId', 'dayNumber'];
const OVERFLOW_NUDGE = 3;

function versionOf(doc: JournalDocumentV2): Version {
  return {
    pages: new Map(doc.pages.map((page) => [page.id, page])),
    items: new Map(doc.pages.flatMap((page) => page.elements.map((element) => [element.id, { pageId: page.id, element }] as const))),
  };
}

const mergeEntries = (sides: Sides<unknown>, prefer: Preferred) =>
  mergeKeyed(sides as Sides<readonly ChecklistItem[]>, (entry) => entry.id, (entry) => mergeFields(entry, prefer) as unknown as ChecklistItem, prefer);

function mergePhotos(sides: Sides<unknown>, prefer: Preferred) {
  const lists = sides as Sides<readonly string[]>;
  const repeats = [lists.mine, lists.theirs].some((list) => list && new Set(list).size !== list.length);
  const merged = repeats ? [] : mergeKeyed(lists, (id) => id, (entry) => entry.mine, prefer);
  return repeats || merged.length > ELEMENT_LIMITS.photoStripPhotos ? pick(sides, prefer) : merged;
}

const BY_ENTRY = {
  items: mergeEntries,
  attachmentIds: mergePhotos,
  fits: (sides: Sides<unknown>, prefer: Preferred) => (sides.mine || sides.theirs ? mergeFields(sides as Sides<object>, prefer) : undefined),
};

function mergeItem(base: Placed | undefined, mine: Placed, theirs: Placed, prefer: Preferred): Placed {
  const flat = (placed: Placed | undefined) => placed && { ...placed.element, pageId: placed.pageId };
  const { pageId, ...element } = mergeFields({ base: flat(base), mine: flat(mine), theirs: flat(theirs) }, prefer, [PLACE, TEXT], BY_ENTRY);
  return { pageId: pageId as string, element: element as unknown as JournalElement };
}

/** Pages where a side changed the layout or changed, added or received an item. Taking something away doesn't count. */
function usedPages(base: Version, side: Version): Set<string> {
  const used = new Set<string>();
  for (const [id, placed] of side.items) if (!sameValue(placed, base.items.get(id))) used.add(placed.pageId);
  for (const [id, page] of side.pages) if (!sameValue(page.layoutId, base.pages.get(id)?.layoutId)) used.add(id);
  return used;
}

function standingPages(base: Version, mine: Version, theirs: Version): Set<string> {
  const kept = (side: Version, other: Version) => {
    const used = usedPages(base, side);
    return [...side.pages.keys()].filter((id) => other.pages.has(id) || !base.pages.has(id) || used.has(id));
  };
  return new Set([...kept(theirs, mine), ...kept(mine, theirs)]);
}

function standingItems(base: Version, mine: Version, theirs: Version, pages: ReadonlySet<string>, prefer: Preferred): Map<string, Placed> {
  const items = new Map<string, Placed>();
  const keepLone = (id: string, placed: Placed, other: Version) => {
    const wentWithItsPage = pages.has(placed.pageId) && !other.pages.has(placed.pageId);
    if (wentWithItsPage || !sameValue(placed, base.items.get(id))) items.set(id, placed);
  };
  for (const [id, placed] of theirs.items) {
    const own = mine.items.get(id);
    if (own) items.set(id, mergeItem(base.items.get(id), own, placed, prefer));
    else keepLone(id, placed, mine);
  }
  for (const [id, placed] of mine.items) if (!theirs.items.has(id)) keepLone(id, placed, theirs);
  return items;
}

const idsOn = (version: Version, pageId: string): string[] => version.pages.get(pageId)?.elements.map((element) => element.id) ?? [];

function mergePage(id: string, base: Version, mine: Version, theirs: Version, items: ReadonlyMap<string, Placed>, prefer: Preferred): JournalPageDocV2 {
  const [own, other] = [mine.pages.get(id), theirs.pages.get(id)];
  const settings = own && other ? (mergeFields({ base: base.pages.get(id), mine: own, theirs: other }, prefer, [DAY], { elements: () => undefined }) as unknown as JournalPageDocV2) : (own ?? other)!;
  const here = new Set([...items].filter(([, placed]) => placed.pageId === id).map(([itemId]) => itemId));
  const order = mergeOrder({ base: idsOn(base, id), mine: idsOn(mine, id), theirs: idsOn(theirs, id) }, here, prefer);
  return { ...settings, elements: order.map((itemId) => items.get(itemId)!.element) };
}

/** Both sides can bring a day back, each with a page of its own. */
function foldRepeatedDays(pages: readonly JournalPageDocV2[], base: Version, theirs: Version): JournalPageDocV2[] {
  const homes = new Map(pages.filter((page) => page.kind === 'day' && page.dayId && theirs.pages.has(page.id)).map((page) => [page.dayId, page.id]));
  const homeOf = (page: JournalPageDocV2) => (page.kind === 'day' && !theirs.pages.has(page.id) ? homes.get(page.dayId) : undefined);
  const moved = new Map<string, JournalElement[]>();
  for (const page of pages) {
    const home = homeOf(page);
    if (home) moved.set(home, [...(moved.get(home) ?? []), ...page.elements.filter((element) => !sameValue(element, base.items.get(element.id)?.element))]);
  }
  return pages.filter((page) => !homeOf(page)).map((page) => (moved.has(page.id) ? { ...page, elements: [...page.elements, ...moved.get(page.id)!] } : page));
}

/** The same in every browser, so two people combining the same versions get the same chapter. */
function followingId(id: string, taken: Set<string>): string {
  const next = `${id}-2`;
  const free = next.length <= CHAPTER_LIMITS.keyChars && !taken.has(next) ? next : createClientId();
  taken.add(free);
  return free;
}

function splitLongLists(page: JournalPageDocV2, taken: Set<string>): JournalPageDocV2 {
  const tooLong = (element: JournalElement) => element.type === 'checklist' && element.items.length > ELEMENT_LIMITS.checklistItems;
  if (!page.elements.some(tooLong)) return page;
  const split = (element: JournalElement): JournalElement[] => {
    if (element.type !== 'checklist' || !tooLong(element)) return [element];
    const { slotId: _slot, ...rest } = element;
    const box = clampMove({ x: element.x + OVERFLOW_NUDGE, y: element.y + OVERFLOW_NUDGE, w: element.w, h: element.h });
    return [
      { ...element, items: element.items.slice(0, ELEMENT_LIMITS.checklistItems) },
      { ...rest, ...box, id: followingId(element.id, taken), items: element.items.slice(ELEMENT_LIMITS.checklistItems) },
    ];
  };
  return { ...page, elements: page.elements.flatMap(split) };
}

function splitFullPage(page: JournalPageDocV2, theirs: Version, taken: Set<string>): JournalPageDocV2[] {
  const over = page.elements.length - CHAPTER_LIMITS.elementsPerPage;
  if (over <= 0) return [page];
  const settled = new Set(idsOn(theirs, page.id));
  const leaving = new Set(page.elements.filter((element) => !settled.has(element.id)).slice(-over));
  const behind: JournalPageDocV2 = { id: followingId(page.id, taken), kind: 'custom', arrangedBy: 'user', elements: [...leaving] };
  return [{ ...page, elements: page.elements.filter((element) => !leaving.has(element)) }, ...splitFullPage(behind, theirs, taken)];
}

/** `mine` and `theirs` both came from `base`. Whatever only one of them changed is kept; `prefer` settles the rest. */
export function combineChapters(base: JournalDocumentV2, mine: JournalDocumentV2, theirs: JournalDocumentV2, prefer: Preferred): JournalDocumentV2 {
  if (sameValue(mine, base)) return theirs;
  if (sameValue(theirs, base)) return mine;
  const [was, own, other] = [versionOf(base), versionOf(mine), versionOf(theirs)];
  const standing = standingPages(was, own, other);
  const items = standingItems(was, own, other, standing, prefer);
  const pageOrder = mergeOrder({ base: [...was.pages.keys()], mine: [...own.pages.keys()], theirs: [...other.pages.keys()] }, standing, prefer);
  const merged = foldRepeatedDays(pageOrder.map((id) => mergePage(id, was, own, other, items, prefer)), was, other);
  const taken = new Set([...merged.map((page) => page.id), ...items.keys()]);
  const pages = merged.flatMap((page) => splitFullPage(splitLongLists(page, taken), other, taken));
  const isOpener = (page: JournalPageDocV2) => page.kind === 'opener';
  const present = new Set(pages.filter((page) => page.kind === 'day').map((page) => page.dayId));
  return {
    version: theirs.version,
    fillMode: pick({ base: base.fillMode, mine: mine.fillMode, theirs: theirs.fillMode }, prefer),
    generatedDayKeys: mergeSet(base.generatedDayKeys, mine.generatedDayKeys, theirs.generatedDayKeys),
    removedDayKeys: mergeSet(base.removedDayKeys, mine.removedDayKeys, theirs.removedDayKeys).filter((key) => !present.has(key)),
    pages: [...pages.filter(isOpener), ...pages.filter((page) => !isOpener(page))],
  };
}

/** Reading a chapter silently drops whatever is over these, so an overfull one must not be saved. */
export function fitsLimits(doc: JournalDocumentV2): boolean {
  return doc.pages.length <= CHAPTER_LIMITS.pages && doc.pages.every((page) => page.elements.length <= CHAPTER_LIMITS.elementsPerPage);
}
