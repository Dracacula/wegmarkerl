import { describe, expect, it } from 'vitest';
import { archiveSizes } from './archivePages';

describe('archiveSizes', () => {
  it('keeps the text at its size on the screen on every upright phone', () => {
    for (const scale of [0.58, 0.6, 0.74]) expect(archiveSizes(scale, true).text * scale).toBeCloseTo(14);
  });

  it('shrinks with the page on a phone held sideways, so a line still fits its width', () => {
    const [sideways, narrow] = [archiveSizes(0.37, true), archiveSizes(0.3, true)];
    expect(sideways.text).toBeLessThanOrEqual(14 / 0.5);
    expect(narrow.text).toBe(sideways.text);
    expect(narrow.line).toBe(sideways.line);
  });

  it('never enlarges the text of a book drawn larger than its size', () => {
    expect(archiveSizes(1.2, false).text).toBe(archiveSizes(1, false).text);
  });
});
