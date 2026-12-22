import { afterEach, describe, expect, it } from 'vitest';
import { isOnText } from './textAt';

const line = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom }) as DOMRect;

/** jsdom lays nothing out: the caret and the line boxes are given. */
function lay(html: string, rects: DOMRect[], caret: 'text' | 'element' = 'text') {
  document.body.innerHTML = html;
  const host = document.querySelector('[data-host]')!;
  const node = host.firstChild!;
  Object.assign(document, { caretPositionFromPoint: () => ({ offsetNode: caret === 'text' ? node : host, offset: 0 }) });
  Range.prototype.getClientRects = () => rects as unknown as DOMRectList;
  return host;
}

describe('isOnText', () => {
  afterEach(() => {
    delete (document as { caretPositionFromPoint?: unknown }).caretPositionFromPoint;
    delete (document as { caretRangeFromPoint?: unknown }).caretRangeFromPoint;
    delete (Range.prototype as { getClientRects?: unknown }).getClientRects;
    document.body.innerHTML = '';
  });
  const lines = [line(10, 10, 200, 30), line(10, 30, 60, 50)];

  it('is true on any line of the text', () => {
    const host = lay('<p data-host>Two lines</p>', lines);
    expect(isOnText(host, 150, 20)).toBe(true);
    expect(isOnText(host, 40, 40)).toBe(true);
  });
  it('is false on the blank space beside a short line or below the text, inside the element box', () => {
    const host = lay('<p data-host>Two lines</p>', lines);
    expect(isOnText(host, 150, 40)).toBe(false);
    expect(isOnText(host, 40, 200)).toBe(false);
  });
  it('is false without a text node under the caret', () => {
    const host = lay('<p data-host>Two lines</p>', lines, 'element');
    expect(isOnText(host, 40, 20)).toBe(false);
  });
  it('is false when the caret snaps to text outside what was pressed', () => {
    lay('<p data-host>Two lines</p><div data-other></div>', lines);
    expect(isOnText(document.querySelector('[data-other]')!, 40, 20)).toBe(false);
  });
  it.each(['stamp', 'sticker', 'map'])('the lettering of a %s is not readable text', (type) => {
    const host = lay(`<div data-element-type="${type}"><span data-host>PERU</span></div>`, lines);
    expect(isOnText(host, 40, 20)).toBe(false);
  });
  it('unselectable lettering is not readable text', () => {
    const host = lay('<span data-host style="user-select: none">“</span>', lines);
    expect(isOnText(host, 40, 20)).toBe(false);
  });
  it('falls back to caretRangeFromPoint', () => {
    const host = lay('<p data-host>Two lines</p>', lines);
    delete (document as { caretPositionFromPoint?: unknown }).caretPositionFromPoint;
    Object.assign(document, { caretRangeFromPoint: () => ({ startContainer: host.firstChild }) });
    expect(isOnText(host, 40, 20)).toBe(true);
  });
});
