import { beforeAll, describe, expect, it } from 'vitest';
import i18n, { setAppLocale } from '@/i18n';
import type { BookLeaf } from '../domain/bookSequence';
import { pagerState } from './pagerState';

const leaf = (key: string, kind: BookLeaf['kind'], number: number | null): BookLeaf => ({ key, kind, number, upcoming: false });
const SEQ = [leaf('cover', 'cover', null), leaf('inside', 'inside-cover', null), leaf('c0', 'contents', 1), leaf('a', 'opener', 2), leaf('b', 'day', 3)];
const text = (index: number, mode: 'spread' | 'single') => pagerState(i18n.t, SEQ, index, mode).pageText;

describe('pagerState', () => {
  beforeAll(() => setAppLocale('en'));

  it('words the cover, the inside cover, one page and two pages', () => {
    expect(text(0, 'spread')).toBe('Front cover');
    expect(text(1, 'single')).toBe('Inside cover');
    expect(text(4, 'single')).toBe('Page 3 of 3');
    expect(text(4, 'spread')).toBe('Pages 2 and 3 of 3');
  });

  it('returns the visible leaves and the stack at each edge', () => {
    const state = pagerState(i18n.t, SEQ, 0, 'spread');
    expect(state.shown.map((l) => l.key)).toEqual(['cover']);
    expect(state.stack.left).toBe(0);
    expect(state.stack.right).toBeGreaterThan(0);
  });
});
