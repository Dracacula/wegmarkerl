import { describe, expect, it } from 'vitest';
import { parseSharedViewParam, resolveSharedSection, withViewParam } from './sharedViewRules';

describe('shared view rules', () => {
  it('shows tickets only when the link includes them', () => {
    expect(parseSharedViewParam('tickets', false)).toBe('itinerary');
    expect(parseSharedViewParam('tickets', true)).toBe('tickets');
    expect(parseSharedViewParam('nonsense', true)).toBe('itinerary');
  });

  it('shows the journal only when the link carries one', () => {
    expect(resolveSharedSection('journal', false, false)).toBe('itinerary');
    expect(resolveSharedSection('journal', false, true)).toBe('journal');
    expect(resolveSharedSection(null, true, true)).toBe('journal');
  });

  it('keeps the default out of the URL and other params untouched', () => {
    const prev = new URLSearchParams('view=map&x=1');
    expect(withViewParam(prev, 'view', 'itinerary').toString()).toBe('x=1');
    expect(withViewParam(prev, 'section', 'journal').toString()).toBe('view=map&x=1&section=journal');
    expect(prev.toString()).toBe('view=map&x=1');
  });
});
