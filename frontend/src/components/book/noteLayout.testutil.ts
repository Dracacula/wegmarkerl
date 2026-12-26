import { act } from '@testing-library/react';
import { vi } from 'vitest';

export const CHARS_PER_LINE = 20;

/** jsdom has no layout: a box holds `room` pixels, a text takes one line per CHARS_PER_LINE characters, and rows stand `rowHeight` tall with `rowGap` between them. */
export function stubTextLayout() {
  const layout = { room: 72, line: 24, fontSize: 0, width: 200, viewer: 200, viewerContent: 1000, rowHeight: 20, rowGap: 5, more: 15 };
  const observers = new Set<() => void>();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly onResize: () => void) {}
      observe() {
        observers.add(this.onResize);
      }
      unobserve() {}
      disconnect() {
        observers.delete(this.onResize);
      }
    }
  );
  const has = (el: Element, name: string) => el.hasAttribute(`data-${name}`);
  const rowsIn = (el: Element) => el.querySelectorAll('[data-fit-row]');
  const rowsHeight = (count: number) => count * layout.rowHeight + Math.max(0, count - 1) * layout.rowGap;
  const linesHeight = (el: Element) => Math.ceil((el.textContent?.length ?? 0) / CHARS_PER_LINE) * layout.line;
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
    const index = has(this, 'fit-row') ? [...rowsIn(this.parentElement!)].indexOf(this) : 0;
    return index * (layout.rowHeight + layout.rowGap);
  });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    if (has(this, 'fit-row')) return layout.rowHeight;
    return has(this, 'fit-more') ? layout.more : 0;
  });
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
    return has(this, 'clamp-box') ? layout.width : 0;
  });
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
    if (has(this, 'clamp-box') || has(this, 'fit-box')) return layout.room;
    if (has(this, 'fit-scroll')) return parseFloat(this.parentElement!.style.height) || 0;
    return has(this, 'note-scroll') ? layout.viewer : 0;
  });
  vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (this: Element) {
    if (has(this, 'clamp-text')) return linesHeight(this);
    if (has(this, 'fit-scroll')) {
      const text = this.querySelector('[data-clamp-text]');
      return text ? linesHeight(text) : rowsHeight(rowsIn(this).length);
    }
    return has(this, 'note-scroll') ? layout.viewerContent : 0;
  });
  const computed = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
    const style = computed(el, pseudo);
    if (rowsIn(el).length > 0) Object.defineProperty(style, 'rowGap', { configurable: true, value: `${layout.rowGap}px` });
    if (has(el, 'clamp-text')) {
      Object.defineProperty(style, 'lineHeight', { configurable: true, value: `${layout.line}px` });
      Object.defineProperty(style, 'fontSize', { configurable: true, value: layout.fontSize ? `${layout.fontSize}px` : '' });
    }
    return style;
  });
  return { layout, resize: () => act(() => observers.forEach((onResize) => onResize())) };
}

export function restoreTextLayout() {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
}
