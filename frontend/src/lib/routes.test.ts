import { describe, expect, it } from 'vitest';
import { isAtlasPath, isJournalPath, journalPath } from './routes';

describe('routes', () => {
  it('builds the journal path, with the encoded trip when there is one', () => {
    expect(journalPath()).toBe('/journal');
    expect(journalPath('')).toBe('/journal');
    expect(journalPath('a b/c')).toBe('/journal/a%20b%2Fc');
  });

  it('matches whole path segments only', () => {
    expect(['/journal', '/journal/1'].every(isJournalPath)).toBe(true);
    expect(['/journals', '/atlas/journal', '/'].some(isJournalPath)).toBe(false);
    expect(['/atlas', '/atlas/', '/atlas/journal'].every(isAtlasPath)).toBe(true);
    expect(['/atlases', '/journal', '/'].some(isAtlasPath)).toBe(false);
  });
});
