import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import type { JournalChapterDto } from '@/lib/types';
import { SYNC_CONFIG } from '../config/sync';
import { parseChapterDocument, serializeChapterDocument, type JournalDocumentV2, type JournalElement } from '../domain/chapterDocument';
import { combineChapters, fitsLimits, reuseUnchanged } from '../domain/combineChapters';
import { doc, note, page } from '../domain/fixtures.testutil';
import { RevisionedDocumentController, type News } from './revisionedDocumentController';

type Doc = JournalDocumentV2;
const base = doc(page('op', [note('n0')], { kind: 'opener' }), page('c1', [note('n1')]), page('c2', [note('n2')]));
const write =
  (id: string, text: string) =>
  (d: Doc): Doc => ({ ...d, pages: d.pages.map((p) => ({ ...p, elements: p.elements.map((e) => (e.id === id ? ({ ...e, text } as JournalElement) : e)) })) });
const text = (d: Doc, id: string) => (d.pages.flatMap((p) => p.elements).find((e) => e.id === id) as { text: string }).text;
const stale = (latest: Doc, revision: number) => new ApiError(409, 'stale', undefined, { latestChapter: { documentJson: JSON.stringify(latest), revision } as JournalChapterDto });

/** The other people and the server: refuses stale saves like the real one. */
function setup(start: Doc = base) {
  const server = { doc: start, revision: 1 };
  const save = vi.fn(async (json: string, expected: number) => {
    if (expected !== server.revision) throw stale(server.doc, server.revision);
    server.doc = JSON.parse(json) as Doc;
    server.revision++;
    return { revision: server.revision, json };
  });
  const state = { held: false };
  const news: News<Doc>[] = [];
  const controller = new RevisionedDocumentController<Doc>({
    key: 'trip',
    revision: 1,
    json: JSON.stringify(start),
    parse: parseChapterDocument,
    serialize: serializeChapterDocument,
    save,
    combining: {
      combine: (b, m, t) => reuseUnchanged(combineChapters(b, m, t, 'mine'), m),
      fits: fitsLimits,
      held: () => state.held,
      onNews: (n) => news.push(n),
    },
  });
  const others = (fn: (d: Doc) => Doc) => {
    server.doc = fn(server.doc);
    server.revision++;
  };
  const poll = () => controller.syncServer(JSON.stringify(server.doc), server.revision);
  return { controller, server, save, state, news, others, poll };
}

describe('a chapter that several people edit', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('takes over news and leaves untouched pages as they are', () => {
    const { controller, others, poll } = setup();
    const before = controller.getDoc();
    others(write('n2', 'theirs'));
    poll();
    expect(text(controller.getDoc(), 'n2')).toBe('theirs');
    expect(controller.getDoc().pages[1]).toBe(before.pages[1]);
    expect(controller.getSnapshot().unsaved).toBe(false);
  });

  it('shows news next to unsaved edits and then saves both', async () => {
    const { controller, server, others, poll, save } = setup();
    controller.update(write('n1', 'mine'));
    others(write('n2', 'theirs'));
    poll();
    expect([text(controller.getDoc(), 'n1'), text(controller.getDoc(), 'n2')]).toEqual(['mine', 'theirs']);
    await controller.flush();
    expect(save).toHaveBeenCalledOnce();
    expect([text(server.doc, 'n1'), text(server.doc, 'n2')]).toEqual(['mine', 'theirs']);
  });

  it('combines a refused save and sends it again without asking', async () => {
    const { controller, server, others, save } = setup();
    controller.update(write('n1', 'mine'));
    others(write('n2', 'theirs'));
    await controller.flush();
    expect(save).toHaveBeenCalledTimes(2);
    expect(controller.getSnapshot()).toMatchObject({ status: 'saved', unsaved: false, conflict: undefined });
    expect([text(server.doc, 'n1'), text(server.doc, 'n2')]).toEqual(['mine', 'theirs']);
    expect(text(controller.getDoc(), 'n2')).toBe('theirs');
  });

  it('lets the later save win on the same text', async () => {
    const { controller, server, others } = setup();
    controller.update(write('n1', 'mine'));
    others(write('n1', 'theirs'));
    await controller.flush();
    expect(text(server.doc, 'n1')).toBe('mine');
  });

  it('gives up after a few refusals in a row, keeps the edit and saves it with the next news', async () => {
    const { controller, server, others, poll, save } = setup();
    save.mockImplementation(async () => {
      others(write('n2', `theirs ${server.revision}`));
      throw stale(server.doc, server.revision);
    });
    controller.update(write('n1', 'mine'));
    await controller.flush();
    expect(save).toHaveBeenCalledTimes(SYNC_CONFIG.combineAttempts);
    expect(controller.getSnapshot()).toMatchObject({ status: 'error', unsaved: true });

    save.mockImplementation(async (json) => ({ revision: 99, json }));
    others(write('n0', 'more'));
    poll();
    await vi.runAllTimersAsync();
    expect(controller.getSnapshot()).toMatchObject({ status: 'saved', unsaved: false });
    expect(text(controller.getDoc(), 'n1')).toBe('mine');
  });

  it('keeps an edit made while a refused save was on its way', async () => {
    const { controller, server, others } = setup();
    controller.update(write('n1', 'first'));
    others(write('n2', 'theirs'));
    const saving = controller.flush();
    controller.update(write('n0', 'second'));
    await saving;
    await vi.runAllTimersAsync();
    expect(['n0', 'n1', 'n2'].map((id) => text(server.doc, id))).toEqual(['second', 'first', 'theirs']);
  });

  it('doesn’t save a chapter that is too full, and saves it once there is room', async () => {
    const pages = Array.from({ length: 119 }, (_, i) => page(`p${i}`, []));
    const { controller, server, others, save, poll } = setup(doc(page('op', [], { kind: 'opener' }), ...pages.slice(0, 118)));
    const add = (id: string) => (d: Doc) => ({ ...d, pages: [...d.pages, page(id, [])] });
    controller.update(add('mine'));
    others(add('theirs'));
    await controller.flush();
    expect(controller.getSnapshot()).toMatchObject({ status: 'error', unsaved: true });
    expect(controller.getDoc().pages).toHaveLength(121);
    expect(save).toHaveBeenCalledOnce();

    others((d) => ({ ...d, pages: d.pages.filter((p) => p.id !== 'p5') }));
    poll();
    await vi.runAllTimersAsync();
    expect(server.doc.pages.map((p) => p.id)).toEqual(expect.arrayContaining(['mine', 'theirs']));
    expect(controller.getSnapshot().status).toBe('saved');
  });
});

describe('while something is in the hand', () => {
  it('keeps news away until it is let go', () => {
    const { controller, state, others, poll } = setup();
    state.held = true;
    const before = controller.getDoc();
    others(write('n1', 'theirs'));
    poll();
    others(write('n2', 'theirs too'));
    poll();
    expect(controller.getDoc()).toBe(before);
    state.held = false;
    controller.settle();
    expect([text(controller.getDoc(), 'n1'), text(controller.getDoc(), 'n2')]).toEqual(['theirs', 'theirs too']);
  });

  it('still saves, with the others’ changes in it, and shows them afterwards', async () => {
    const { controller, server, state, others } = setup();
    state.held = true;
    controller.update(write('n1', 'typed'));
    others(write('n2', 'theirs'));
    await controller.flush();
    expect([text(server.doc, 'n1'), text(server.doc, 'n2')]).toEqual(['typed', 'theirs']);
    expect(text(controller.getDoc(), 'n2')).toBe(text(base, 'n2'));

    controller.update(write('n1', 'typed on'));
    await controller.flush();
    expect([text(server.doc, 'n1'), text(server.doc, 'n2')]).toEqual(['typed on', 'theirs']);

    state.held = false;
    controller.settle();
    expect(controller.getDoc()).toEqual(parseChapterDocument(JSON.stringify(server.doc)));
    expect(controller.getSnapshot().unsaved).toBe(false);
  });

  it('puts back only my own start when the gesture is cancelled', async () => {
    const { controller, server, state, others } = setup();
    state.held = true;
    const start = controller.getDoc();
    controller.update(write('n1', 'dragged'));
    others(write('n2', 'theirs'));
    await controller.flush();
    controller.update(() => start);
    state.held = false;
    controller.settle();
    await controller.flush();
    for (const d of [server.doc, controller.getDoc()]) expect([text(d, 'n1'), text(d, 'n2')]).toEqual([text(base, 'n1'), 'theirs']);
  });
});
