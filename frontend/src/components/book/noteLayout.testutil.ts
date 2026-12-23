import { act } from '@testing-library/react';
import { vi } from 'vitest';

export const CHARS_PER_LINE = 20;

/** jsdom has no layout: a text box holds `room` pixels, and a text takes one line per CHARS_PER_LINE characters. */
export function stubTextLayout() {
  const layout = { room: 72, line: 24, fontSize: 0, width: 200, viewer: 200, viewerContent: 1000 };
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
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
    return has(this, 'clamp-box') ? layout.width : 0;
  });
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
    if (has(this, 'clamp-box')) return layout.room;
    return has(this, 'note-scroll') ? layout.viewer : 0;
  });
  vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (this: Element) {
    if (has(this, 'clamp-text')) return Math.ceil((this.textContent?.length ?? 0) / CHARS_PER_LINE) * layout.line;
    return has(this, 'note-scroll') ? layout.viewerContent : 0;
  });
  const computed = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
    const style = computed(el, pseudo);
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
