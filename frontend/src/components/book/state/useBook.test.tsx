import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import type { JournalBookDto, JournalChapterDto, JournalResponseDto, JournalTripDto } from '@/lib/types';
import { defaultBookDocument } from '../domain/bookDocument';
import type { JournalElement, JournalPageDocV2 } from '../domain/chapterDocument';
import { SYNC_CONFIG } from '../config/sync';
import { PAGE_CHROME } from '../config/pageChrome';
import { PAGE_H } from '../config/stage';
import { patchPageElement } from '../domain/patchElement';
import { commitElement } from '../domain/reparent';
import { JOURNAL_QUERY_KEY } from '@/lib/atlasCache';
import { sharingDto, waitingCopyDto } from '../membership.testutil';
import { useBook } from './useBook';

const mocks = vi.hoisted(() => ({
  journal: vi.fn(),
  book: vi.fn(),
  saveBook: vi.fn(),
  saveChapter: vi.fn(),
  upload: vi.fn(),
  waitingCopy: vi.fn(),
}));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      atlas: {
        ...actual.api.atlas,
        journal: mocks.journal,
        book: mocks.book,
        saveBook: mocks.saveBook,
        saveJournalChapter: mocks.saveChapter,
        waitingJournalCopy: mocks.waitingCopy,
      },
      attachments: { ...actual.api.attachments, upload: mocks.upload },
    },
  };
});

const TODAY = '2026-06-15';
const TRIP = '00000000-0000-4000-8000-000000000001';
const DAY0 = '00000000-0000-4000-8000-000000000100';
const DAY1 = '00000000-0000-4000-8000-000000000101';
const LEGACY_TEXT = '  a\r\nb\u00a0 ';

const sticker = (id: string, x: number): JournalElement =>
  ({ id, type: 'sticker', stickerId: 'sunburst', x, y: 10, w: 10, h: 10, rotation: 0, zIndex: 1 }) as JournalElement;

const legacyNote = {
  id: 'legacy', type: 'note', text: LEGACY_TEXT, fontScale: 1, x: 10, y: 40, w: 50, h: 20, rotation: 0, zIndex: 2, legacyNote: true,
} as JournalElement;

function chapterJson(pages?: JournalPageDocV2[]): string {
  return JSON.stringify({
    version: 2,
    fillMode: 'autopilot',
    generatedDayKeys: [],
    removedDayKeys: [],
    pages: pages ?? [
      { id: 'op', kind: 'opener', arrangedBy: 'auto', elements: [] },
      { id: 'd0', kind: 'day', dayId: DAY0, dayNumber: 1, arrangedBy: 'auto', elements: [legacyNote, sticker('s1', 60)] },
      { id: 'd1', kind: 'day', dayId: DAY1, dayNumber: 2, arrangedBy: 'auto', elements: [] },
    ],
  });
}

function chapterDto(json: string, revision: number): JournalChapterDto {
  return {
    id: 'ch-1', tripId: TRIP, isShared: false, ownerUserId: null, schemaVersion: 2, documentJson: json,
    revision, canEdit: true, updatedByUserId: null, updatedByDisplayName: null, createdAt: '', updatedAt: '',
  };
}

function journalResponse(json = chapterJson(), revision = 1): JournalResponseDto {
  const trip = {
    tripId: TRIP, title: 'Trip', startDate: '2026-06-14', endDate: null, countries: [], stops: [], note: '',
    imageAttachmentIds: [], images: [], canUploadPhotos: true,
    days: [
      { dayId: DAY0, dayNumber: 1, kind: 'Day', date: '2026-06-14', title: 'D1', isUpcoming: false },
      { dayId: DAY1, dayNumber: 2, kind: 'Day', date: TODAY, title: 'D2', isUpcoming: false },
    ],
    activeChapter: chapterDto(json, revision),
  } as unknown as JournalTripDto;
  return { trips: [trip], scratchedCount: 0, underFoilCount: 0, today: TODAY };
}

const bookDto = (revision = 1): JournalBookDto => ({
  documentJson: JSON.stringify(defaultBookDocument()),
  revision,
  updatedAt: null,
});

async function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const view = renderHook(() => useBook(), { wrapper });
  await waitFor(() => expect(view.result.current.isLoading).toBe(false));
  return { ...view, client };
}

const savedChapterJson = (call = 0) => mocks.saveChapter.mock.calls[call][1].documentJson as string;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.journal.mockResolvedValue(journalResponse());
  mocks.book.mockResolvedValue(bookDto());
  mocks.saveBook.mockImplementation(async (body) => ({ documentJson: body.documentJson, revision: body.expectedRevision + 1, updatedAt: null }));
  mocks.saveChapter.mockImplementation(async (_t, body) => chapterDto(body.documentJson, body.expectedRevision + 1));
});

describe('useBook loading', () => {
  it('exposes trips, the server today, the sequence and both document kinds', async () => {
    const { result } = await mount();
    expect(result.current.today).toBe(TODAY);
    expect(result.current.trips).toHaveLength(1);
    expect(result.current.sequence.map((l) => l.kind)).toEqual(
      expect.arrayContaining(['cover', 'inside-cover', 'contents', 'opener', 'day'])
    );
    expect(result.current.book.doc.cover.linen).toBe(defaultBookDocument().cover.linen);
    expect(result.current.chapter(TRIP)?.doc.pages).toHaveLength(3);
    expect(result.current.chapter('unknown')).toBeUndefined();
  });

  it('shows page structure changes in the sequence before they are saved', async () => {
    const { result } = await mount();
    const before = result.current.sequence.filter((l) => l.tripId === TRIP).length;
    act(() => result.current.chapter(TRIP)!.update((d) => ({ ...d, pages: d.pages.slice(0, 2) })));
    expect(result.current.sequence.filter((l) => l.tripId === TRIP).length).toBe(before - 1);
  });
});

describe('useBook history', () => {
  it('undo restores a cover edit and a page edit in order', async () => {
    const { result } = await mount();
    const cover0 = result.current.book.doc.cover.foil;

    act(() => result.current.book.update((d) => ({ ...d, cover: { ...d.cover, foil: 'silver' } })));
    act(() => result.current.history.commit('cover'));
    act(() => result.current.chapter(TRIP)!.update((d) => ({ ...d, pages: d.pages.slice(0, 2) })));
    act(() => result.current.history.commit('page'));
    expect(result.current.history.canUndo).toBe(true);
    expect(result.current.history.canRedo).toBe(false);

    act(() => result.current.history.undo());
    expect(result.current.chapter(TRIP)!.doc.pages).toHaveLength(3);
    expect(result.current.book.doc.cover.foil).toBe('silver');

    act(() => result.current.history.undo());
    expect(result.current.book.doc.cover.foil).toBe(cover0);
    expect(result.current.history.canUndo).toBe(false);
    expect(result.current.history.canRedo).toBe(true);

    act(() => result.current.history.redo());
    act(() => result.current.history.redo());
    expect(result.current.book.doc.cover.foil).toBe('silver');
    expect(result.current.chapter(TRIP)!.doc.pages).toHaveLength(2);
  });

  it('undo reverts edits that were not committed yet', async () => {
    const { result } = await mount();
    act(() => result.current.book.update((d) => ({ ...d, cover: { ...d.cover, title: 'Alps' } })));
    act(() => result.current.history.undo());
    expect(result.current.book.doc.cover.title).toBeUndefined();
  });

  it('history caps at 40', async () => {
    const { result } = await mount();
    for (let i = 1; i <= 45; i++) {
      act(() => result.current.book.update((d) => ({ ...d, cover: { ...d.cover, title: `t${i}` } })));
      act(() => result.current.history.commit(`edit ${i}`));
    }
    let undone = 0;
    while (result.current.history.canUndo && undone < 100) {
      act(() => result.current.history.undo());
      undone++;
    }
    expect(SYNC_CONFIG.historyMaxDepth).toBe(40);
    expect(undone).toBe(40);
    expect(result.current.book.doc.cover.title).toBe('t5');
  });

  it('ignores a commit when nothing changed', async () => {
    const { result } = await mount();
    act(() => result.current.history.commit('noop'));
    expect(result.current.history.canUndo).toBe(false);
  });
});

describe('useBook chapter sync', () => {
  it('sends a seeded private note byte for byte after an unrelated edit', async () => {
    const { result } = await mount();
    act(() =>
      result.current.chapter(TRIP)!.update((d) => ({
        ...d,
        pages: d.pages.map((p) =>
          p.id === 'd0'
            ? { ...p, elements: p.elements.map((el) => (el.id === 's1' ? { ...el, x: 33 } : el)) }
            : p
        ),
      }))
    );
    await act(() => result.current.chapter(TRIP)!.flush());

    const sent = JSON.parse(savedChapterJson());
    const note = sent.pages[1].elements.find((el: { id: string }) => el.id === 'legacy');
    expect(note.text).toBe(LEGACY_TEXT);
    expect(note.legacyNote).toBe(true);
    expect(sent.pages[1].elements.find((el: { id: string }) => el.id === 's1').x).toBe(33);
    expect(mocks.saveChapter).toHaveBeenCalledWith(TRIP, expect.objectContaining({ chapterId: 'ch-1', expectedRevision: 1 }));
  });

  it('keeps the note intact through undo and redo', async () => {
    const { result } = await mount();
    act(() => result.current.chapter(TRIP)!.update((d) => ({ ...d, pages: d.pages.slice(0, 1) })));
    act(() => result.current.history.commit('drop'));
    act(() => result.current.history.undo());
    await act(() => result.current.chapter(TRIP)!.flush());
    const note = JSON.parse(savedChapterJson(0)).pages[1].elements.find((el: { id: string }) => el.id === 'legacy');
    expect(note).toMatchObject({ text: LEGACY_TEXT, legacyNote: true });
  });

  it('an edited migrated note stays shareable on later saves, and undoing the edit makes it private again', async () => {
    const { result } = await mount();
    const write = (text: string) =>
      act(() => result.current.chapter(TRIP)!.update((d) => patchPageElement(d, 1, 'legacy', (el) => ({ ...el, text }) as JournalElement)));
    const sentNote = () => JSON.parse(savedChapterJson(mocks.saveChapter.mock.calls.length - 1)).pages[1].elements.find((el: { id: string }) => el.id === 'legacy');

    write('now public');
    act(() => result.current.history.commit('text'));
    await act(() => result.current.chapter(TRIP)!.flush());
    write('now public, twice');
    act(() => result.current.history.commit('text'));
    await act(() => result.current.chapter(TRIP)!.flush());
    expect(sentNote()).toMatchObject({ text: 'now public, twice', legacyNoteEdited: true });
    expect(sentNote().legacyNote).toBeUndefined();

    act(() => result.current.history.undo());
    act(() => result.current.history.undo());
    await act(() => result.current.chapter(TRIP)!.flush());
    expect(sentNote()).toMatchObject({ text: LEGACY_TEXT, legacyNote: true });
    expect(sentNote().legacyNoteEdited).toBeUndefined();
  });

  it('a save refused because of a server fill is combined with it and sent again', async () => {
    mocks.saveChapter.mockRejectedValueOnce(
      new ApiError(409, 'conflict', undefined, { latestChapter: chapterDto(chapterJson([]), 7) })
    );
    const { result } = await mount();
    act(() => result.current.chapter(TRIP)!.update((d) => ({ ...d, fillMode: 'manual' })));
    await act(() => result.current.chapter(TRIP)!.flush());

    expect(result.current.chapter(TRIP)!.status).toBe('saved');
    expect(mocks.saveChapter).toHaveBeenLastCalledWith(TRIP, expect.objectContaining({ expectedRevision: 7 }));
    expect(JSON.parse(savedChapterJson(1))).toMatchObject({ fillMode: 'manual', pages: [] });
    expect(result.current.chapter(TRIP)!.doc).toMatchObject({ fillMode: 'manual', pages: [] });
  });

  it('adopts a server fill while clean, and undo still takes back only my own edit', async () => {
    const { result, client } = await mount();
    act(() => result.current.chapter(TRIP)!.update((d) => ({ ...d, fillMode: 'assist' })));
    await act(() => result.current.chapter(TRIP)!.flush());
    act(() => result.current.history.commit('mode'));

    const filled = JSON.stringify({ ...JSON.parse(chapterJson([])), fillMode: 'assist' });
    mocks.journal.mockResolvedValue(journalResponse(filled, 9));
    await act(() => client.invalidateQueries({ queryKey: JOURNAL_QUERY_KEY }));
    await waitFor(() => expect(result.current.chapter(TRIP)!.doc.pages).toHaveLength(0));

    act(() => result.current.history.undo());
    expect(result.current.chapter(TRIP)!.doc).toMatchObject({ fillMode: 'autopilot', pages: [] });
  });

  it('shows a server fill next to unsaved local edits and saves both', async () => {
    const { result, client } = await mount();
    act(() => result.current.chapter(TRIP)!.update((d) => ({ ...d, fillMode: 'manual' })));

    mocks.journal.mockResolvedValue(journalResponse(chapterJson([]), 9));
    await act(() => client.invalidateQueries({ queryKey: JOURNAL_QUERY_KEY }));
    await waitFor(() => expect(result.current.chapter(TRIP)!.doc).toMatchObject({ fillMode: 'manual', pages: [] }));

    await act(() => result.current.chapter(TRIP)!.flush());
    expect(mocks.saveChapter).toHaveBeenCalledOnce();
    expect(mocks.saveChapter).toHaveBeenLastCalledWith(TRIP, expect.objectContaining({ expectedRevision: 9 }));
    expect(result.current.chapter(TRIP)!.status).toBe('saved');
  });

  it('takes a different chapter of the same trip over completely, even at a lower revision, and saves into it', async () => {
    const { result, client } = await mount();
    const swapped = journalResponse(chapterJson([{ id: 'op2', kind: 'opener', arrangedBy: 'auto', elements: [] }]), 1);
    swapped.trips[0].activeChapter = { ...swapped.trips[0].activeChapter!, id: 'ch-shared', isShared: true };
    mocks.journal.mockResolvedValue(swapped);
    await act(() => client.invalidateQueries({ queryKey: JOURNAL_QUERY_KEY }));

    await waitFor(() => expect(result.current.chapter(TRIP)!.doc.pages.map((p) => p.id)).toEqual(['op2']));
    expect(result.current.history.canUndo).toBe(false);
    act(() => result.current.chapter(TRIP)!.update((d) => ({ ...d, fillMode: 'manual' })));
    await act(() => result.current.chapter(TRIP)!.flush());
    expect(mocks.saveChapter).toHaveBeenLastCalledWith(TRIP, expect.objectContaining({ chapterId: 'ch-shared', expectedRevision: 1 }));
  });

  it('an unsaved edit of the old chapter is saved into the old chapter when a remote swap replaces it, never into the new one', async () => {
    const { result, client } = await mount();
    const oldChapterId = mocks.journal.mock.results[0] ? (await mocks.journal.mock.results[0].value).trips[0].activeChapter.id : undefined;
    act(() => result.current.chapter(TRIP)!.update((d) => ({ ...d, fillMode: 'manual' })));
    const swapped = journalResponse(chapterJson([{ id: 'op2', kind: 'opener', arrangedBy: 'auto', elements: [] }]), 1);
    swapped.trips[0].activeChapter = { ...swapped.trips[0].activeChapter!, id: 'ch-shared', isShared: true };
    mocks.journal.mockResolvedValue(swapped);
    await act(() => client.invalidateQueries({ queryKey: JOURNAL_QUERY_KEY }));
    await waitFor(() => expect(result.current.chapter(TRIP)!.doc.pages.map((p) => p.id)).toEqual(['op2']));
    await waitFor(() => expect(mocks.saveChapter).toHaveBeenCalled());

    const targets = mocks.saveChapter.mock.calls.map((call) => call[1].chapterId);
    expect(oldChapterId).toBeDefined();
    expect(targets).not.toContain('ch-shared');
    expect(targets).toEqual([oldChapterId]);
    expect(result.current.chapter(TRIP)!.doc.pages.map((p) => p.id)).toEqual(['op2']);
    expect(client.getQueryData<JournalResponseDto>(JOURNAL_QUERY_KEY)!.trips[0].activeChapter!.id).toBe('ch-shared');
    expect(result.current.lostEditsIn).toBeNull();
  });

  it.each(['before', 'after'] as const)('says so when the old chapter refuses the unsaved edit, sent %s the swap', async (sent) => {
    const { result, client } = await mount();
    mocks.saveChapter.mockRejectedValue(new ApiError(403, 'archived'));
    const swapped = journalResponse(chapterJson([{ id: 'op2', kind: 'opener', arrangedBy: 'auto', elements: [] }]), 1);
    swapped.trips[0].activeChapter = { ...swapped.trips[0].activeChapter!, id: 'ch-shared', isShared: true };
    mocks.journal.mockResolvedValue(swapped);
    act(() => result.current.chapter(TRIP)!.update((d) => ({ ...d, fillMode: 'manual' }), { immediate: sent === 'before' }));
    if (sent === 'after') await act(() => client.invalidateQueries({ queryKey: JOURNAL_QUERY_KEY }));

    await waitFor(() => expect(result.current.lostEditsIn).toBe(TRIP));
    expect(result.current.chapter(TRIP)!.doc.pages.map((p) => p.id)).toEqual(['op2']);
    expect(mocks.saveChapter.mock.calls.map((call) => call[1].chapterId)).not.toContain('ch-shared');
  });

  it('saves the book with its revision', async () => {
    const { result } = await mount();
    act(() => result.current.book.update((d) => ({ ...d, cover: { ...d.cover, title: 'Alps' } })));
    await act(() => result.current.book.flush());
    expect(mocks.saveBook).toHaveBeenCalledWith(expect.objectContaining({ expectedRevision: 1 }));
    expect(JSON.parse(mocks.saveBook.mock.calls[0][0].documentJson).cover.title).toBe('Alps');
  });

  it('a book conflict exposes the latest book', async () => {
    mocks.saveBook.mockRejectedValueOnce(
      new ApiError(409, 'conflict', undefined, { latestBook: bookDto(9) })
    );
    const { result } = await mount();
    act(() => result.current.book.update((d) => ({ ...d, cover: { ...d.cover, title: 'Alps' } })));
    await act(() => result.current.book.flush());
    expect(result.current.book.status).toBe('conflict');
    expect(result.current.book.conflict?.latestRevision).toBe(9);
  });
});

describe('useBook when the shared chapter is no longer mine', () => {
  const together = (): JournalResponseDto => {
    const journal = journalResponse();
    const [trip] = journal.trips;
    return { ...journal, trips: [{ ...trip, role: 'Editor', sharing: sharingDto({ state: 'Joined', inSharedChapter: true }), activeChapter: { ...trip.activeChapter!, isShared: true } }] };
  };
  const removed = (): JournalResponseDto => {
    const journal = together();
    return { ...journal, trips: [{ ...journal.trips[0], sharing: sharingDto({ state: 'Removed', waitingCopy: waitingCopyDto() }), activeChapter: null }] };
  };
  const copyPages = (x: number): JournalPageDocV2[] => [
    { id: 'op', kind: 'opener', arrangedBy: 'auto', elements: [] },
    { id: 'd0', kind: 'day', dayId: DAY0, dayNumber: 1, arrangedBy: 'auto', elements: [legacyNote, sticker('s1', 60), sticker('theirs', x)] },
    { id: 'd1', kind: 'day', dayId: DAY1, dayNumber: 2, arrangedBy: 'auto', elements: [] },
  ];
  const copy = (revision: number, x = 5) => ({ ...chapterDto(chapterJson(copyPages(x)), revision), id: 'copy' });

  async function typeThenGetRemoved() {
    mocks.journal.mockResolvedValue(together());
    const view = await mount();
    mocks.journal.mockResolvedValue(removed());
    mocks.saveChapter.mockImplementation(async (_trip: string, body: { chapterId: string; expectedRevision: number; documentJson: string }) => {
      if (body.chapterId === 'ch-1') throw new ApiError(403, 'no longer yours');
      return { ...copy(body.expectedRevision + 1), documentJson: body.documentJson };
    });
    act(() => view.result.current.chapter(TRIP)!.update((d) => patchPageElement(d, 1, 's1', (el) => ({ ...el, x: 33 }) as JournalElement), { immediate: true }));
    return view;
  }
  const savesTo = (id: string) => mocks.saveChapter.mock.calls.filter((call) => call[1].chapterId === id);

  it('puts the refused edit into the waiting copy, next to what the copy holds, and never sends it to the shared chapter again', async () => {
    mocks.waitingCopy.mockResolvedValue(copy(1));
    const { result } = await typeThenGetRemoved();

    await waitFor(() => expect(savesTo('copy')).toHaveLength(1));
    const elements = JSON.parse(savesTo('copy')[0][1].documentJson).pages[1].elements as JournalElement[];
    expect(elements.find((e) => e.id === 's1')).toMatchObject({ x: 33 });
    expect(elements.some((e) => e.id === 'theirs')).toBe(true);
    expect(savesTo('ch-1')).toHaveLength(1);
    expect(result.current.chapter(TRIP)).toBeUndefined();
    expect(result.current.lostEditsIn).toBeNull();
  });

  it('says so when the copy does not take the edit either', async () => {
    mocks.waitingCopy.mockRejectedValue(new ApiError(404, 'no copy'));
    const { result } = await typeThenGetRemoved();

    await waitFor(() => expect(result.current.lostEditsIn).toBe(TRIP));
    expect(savesTo('copy')).toHaveLength(0);
  });

  it('writes nothing to the copy when there was nothing unsaved', async () => {
    mocks.journal.mockResolvedValue(together());
    const { result, client } = await mount();
    mocks.journal.mockResolvedValue(removed());
    await act(async () => void (await client.invalidateQueries({ queryKey: JOURNAL_QUERY_KEY })));

    await waitFor(() => expect(result.current.chapter(TRIP)).toBeUndefined());
    expect(mocks.saveChapter).not.toHaveBeenCalled();
    expect(mocks.waitingCopy).not.toHaveBeenCalled();
  });
});

describe('useBook quickAdd', () => {
  it("adds a note to today's page and marks it arranged by the user", async () => {
    const { result } = await mount();
    let placed: unknown;
    act(() => {
      placed = result.current.quickAdd('note', { text: 'Dinner' });
    });
    expect(placed).toMatchObject({ tripId: TRIP, pageId: 'd1' });
    const page = result.current.chapter(TRIP)!.doc.pages.find((p) => p.id === 'd1')!;
    expect(page.arrangedBy).toBe('user');
    expect(page.elements).toHaveLength(1);
    expect(page.elements[0]).toMatchObject({ type: 'note', text: 'Dinner' });
    expect(result.current.chapter(TRIP)!.doc.pages.find((p) => p.id === 'd0')!.arrangedBy).toBe('auto');
    expect(result.current.history.canUndo).toBe(true);
  });

  it('adds a photo and returns null when nothing is eligible', async () => {
    const { result } = await mount();
    act(() => {
      result.current.quickAdd('photo', { attachmentId: 'att-1' });
    });
    expect(result.current.chapter(TRIP)!.doc.pages.find((p) => p.id === 'd1')!.elements[0]).toMatchObject({
      type: 'photo',
      attachmentId: 'att-1',
    });
    let none: unknown = 'unset';
    act(() => {
      none = result.current.quickAdd('note', { text: 'x', tripId: '00000000-0000-4000-8000-0000000000ff' });
    });
    expect(none).toBeNull();
  });
});

describe('useBook uploadPhoto', () => {
  it('uploads to the trip and refreshes the journal', async () => {
    mocks.upload.mockResolvedValue({ id: 'att-9' });
    const { result } = await mount();
    const file = new File(['x'], 'beach.png', { type: 'image/png' });
    await act(async () => {
      await expect(result.current.uploadPhoto(TRIP, file)).resolves.toMatchObject({ id: 'att-9' });
    });
    expect(mocks.upload).toHaveBeenCalledWith(TRIP, expect.objectContaining({ ownerType: 'Trip', ownerId: TRIP, kind: 'Image', file }));
    await waitFor(() => expect(mocks.journal).toHaveBeenCalledTimes(2));
  });

  it('rejects non-image files without calling the API', async () => {
    const { result } = await mount();
    await act(async () => {
      await expect(result.current.uploadPhoto(TRIP, new File(['x'], 'a.txt', { type: 'text/plain' }))).rejects.toThrow();
    });
    expect(mocks.upload).not.toHaveBeenCalled();
  });
});

describe('useBook header band', () => {
  const BAND_BOTTOM = ((PAGE_CHROME.headerY + PAGE_CHROME.headerH) / PAGE_H) * 100;
  const besideTitle = (id: string) =>
    ({ id, type: 'note', text: 'n', fontScale: 1, x: 72, y: 8, w: 20, h: 30, rotation: 0, zIndex: 1 }) as JournalElement;
  const pages = (): JournalPageDocV2[] => [
    { id: 'd0', kind: 'day', dayId: DAY0, dayNumber: 1, arrangedBy: 'user', elements: [besideTitle('a')] },
    { id: 'd1', kind: 'day', dayId: DAY1, dayNumber: 2, arrangedBy: 'user', elements: [besideTitle('b')] },
  ];
  const withUpcomingSecondDay = () => {
    const response = journalResponse(chapterJson(pages()));
    response.trips[0].days![1] = { ...response.trips[0].days![1], date: '2026-06-20' };
    mocks.journal.mockResolvedValue(response);
  };
  const first = (result: { current: ReturnType<typeof useBook> }, pageId: string) =>
    result.current.chapter(TRIP)!.doc.pages.find((p) => p.id === pageId)!.elements[0];

  it('uses the wide header of an upcoming day and the narrow one of an arrived day, when the chapter loads', async () => {
    withUpcomingSecondDay();
    const { result } = await mount();
    expect(first(result, 'd0').y).toBe(8);
    expect(first(result, 'd1').y).toBeCloseTo(BAND_BOTTOM, 2);
  });

  it('keeps an edit that lands beside the title of an upcoming day out of its band', async () => {
    withUpcomingSecondDay();
    const { result } = await mount();
    act(() => result.current.chapter(TRIP)!.update((doc) => commitElement(doc, 'd1', { ...first(result, 'd1'), y: 5 })));
    expect(first(result, 'd1').y).toBeCloseTo(BAND_BOTTOM, 2);
    act(() => result.current.chapter(TRIP)!.update((doc) => commitElement(doc, 'd0', { ...first(result, 'd0'), y: 5 })));
    expect(first(result, 'd0').y).toBe(5);
  });
});

describe('undo after the chapter became shared', () => {
  const SECRET = 'Door code 4417';
  const notes = (ids: readonly string[], text: string) =>
    ids.map((id) => ({ ...legacyNote, id, text: text && `${text} ${id}`, legacyNote: text ? true : undefined }) as JournalElement);
  const pages = (elements: JournalElement[]): JournalPageDocV2[] => [{ id: 'd0', kind: 'day', dayId: DAY0, dayNumber: 1, arrangedBy: 'user', elements }];

  it('never brings the left-out private note back, not even through a step from before', async () => {
    mocks.journal.mockResolvedValue(journalResponse(chapterJson(pages(notes(['a', 'b'], SECRET)))));
    mocks.book.mockResolvedValue(bookDto());
    mocks.saveChapter.mockImplementation(async (_trip, body) => chapterDto(body.documentJson, body.expectedRevision + 1));
    const { result, client } = await mount();

    act(() => result.current.chapter(TRIP)!.update((doc) => ({ ...doc, pages: doc.pages.map((page) => ({ ...page, elements: page.elements.filter((e) => e.id !== 'a') })) })));
    act(() => result.current.history.commit('delete'));
    await act(async () => void (await result.current.chapter(TRIP)!.flush()));
    expect(result.current.history.canUndo).toBe(true);

    const shared = { ...chapterDto(chapterJson(pages(notes(['b'], ''))), 9), isShared: true };
    const response = journalResponse();
    mocks.journal.mockResolvedValue({ ...response, trips: [{ ...response.trips[0], activeChapter: shared }] });
    await act(async () => void (await client.refetchQueries({ queryKey: JOURNAL_QUERY_KEY })));
    await waitFor(() => expect(result.current.chapter(TRIP)!.doc.pages[0].elements[0]).toMatchObject({ id: 'b', text: '' }));

    act(() => result.current.history.undo());
    expect(JSON.stringify(result.current.chapter(TRIP)!.getDoc())).not.toContain(SECRET);
    await act(async () => void (await result.current.chapter(TRIP)!.flush()));

    expect(mocks.saveChapter.mock.calls.slice(1).map((call) => call[1].documentJson).join()).not.toContain(SECRET);
    expect(result.current.history.canUndo).toBe(false);
  });
});
