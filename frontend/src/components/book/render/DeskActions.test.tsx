import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { DeskActions, type DeskAction } from './DeskActions';

const GAP = 6;

let observers: Array<{ callback: ResizeObserverCallback; disconnect: ReturnType<typeof vi.fn> }> = [];
const resized = (callback: ResizeObserverCallback, width: number) => callback([{ contentRect: { width } } as ResizeObserverEntry], {} as ResizeObserver);
const rect = (left: number, width: number) => ({ left, right: left + width, width, top: 0, bottom: 0, height: 0, x: left, y: 0, toJSON: () => ({}) }) as DOMRect;

/** Lays the row out by hand: the item widths follow the label, the group their sum, the row the group plus a fixed 300 px (nav and gear). */
function layOut(switchRight: number) {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.dataset.foldItem) return rect(0, Number((this.firstElementChild as HTMLElement).dataset.w));
    if (this.dataset.testid === 'desk-actions') {
      const items = [...this.querySelectorAll<HTMLElement>('[data-fold-item]')];
      return rect(0, items.reduce((sum, item) => sum + Number((item.firstElementChild as HTMLElement).dataset.w), 0) + GAP * (items.length - 1));
    }
    if (this.dataset.testid === 'row') {
      const group = this.querySelector<HTMLElement>('[data-testid="desk-actions"]')!;
      return rect(1000 - (group.getBoundingClientRect().width + 300), group.getBoundingClientRect().width + 300);
    }
    if (this.dataset.testid === 'anchor') return rect(switchRight - 180, 180);
    return rect(0, 0);
  });
}

const items: DeskAction[] = [
  { id: 'status', render: (folded) => <span data-testid="status" data-w={folded ? 22 : 60} /> },
  { id: 'quickAdd', render: (folded) => <span data-testid="quick" data-w={folded ? 32 : 90} /> },
  { id: 'done', render: () => <span data-testid="done" data-w={80} /> },
];

function mounted(list: readonly DeskAction[] = items) {
  const anchor = createRef<HTMLDivElement>();
  return render(
    <header>
      <div ref={anchor} data-testid="anchor" />
      <div data-testid="row">
        <DeskActions items={list} anchor={anchor} watch="en" />
      </div>
    </header>
  );
}

const widthOf = (id: string) => Number(screen.getByTestId(id).dataset.w);

describe('DeskActions folding', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    observers = [];
    Reflect.deleteProperty(document, 'fonts');
  });

  const stubObserver = () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        disconnect = vi.fn();
        constructor(callback: ResizeObserverCallback) {
          observers.push({ callback, disconnect: this.disconnect });
        }
        observe() {}
        unobserve() {}
      }
    );
  };

  it('keeps every label while the group is 16 px clear of the switch', () => {
    layOut(440);
    mounted();
    expect(widthOf('status')).toBe(60);
    expect(widthOf('quick')).toBe(90);
  });

  it('turns Saved into its icon first, then Quick add, and never the Done button', () => {
    layOut(470);
    mounted();
    expect(widthOf('status')).toBe(22);
    expect(widthOf('quick')).toBe(90);
    vi.restoreAllMocks();
    document.body.innerHTML = '';
    layOut(520);
    mounted();
    expect(widthOf('status')).toBe(22);
    expect(widthOf('quick')).toBe(32);
    expect(widthOf('done')).toBe(80);
  });

  it('leaves everything unfolded when nothing has a layout, as in a test renderer', () => {
    mounted();
    expect(widthOf('status')).toBe(60);
  });

  it('measures the icon form of each item instead of trusting a configured size', () => {
    layOut(470);
    const wide: DeskAction[] = [
      { id: 'status', render: (folded) => <span data-testid="status" data-w={folded ? 36 : 60} /> },
      items[1],
      items[2],
    ];
    mounted(wide);
    expect(widthOf('status')).toBe(36);
    expect(widthOf('quick')).toBe(32);
  });

  it('settles a resize before the next paint: the folded form is there when the observer callback returns', () => {
    stubObserver();
    layOut(440);
    mounted();
    expect(widthOf('status')).toBe(60);
    resized(observers[0].callback, 1000);
    expect(widthOf('status')).toBe(60);
    vi.restoreAllMocks();
    layOut(520);
    resized(observers[0].callback, 900);
    expect(widthOf('status')).toBe(22);
    expect(widthOf('quick')).toBe(32);
  });

  it('does not measure again for the observer first report of an unchanged width', () => {
    stubObserver();
    layOut(440);
    mounted();
    const spy = vi.mocked(HTMLElement.prototype.getBoundingClientRect);
    spy.mockClear();
    resized(observers[0].callback, 1000);
    expect(spy).not.toHaveBeenCalled();
  });

  it('stops observing on unmount and ignores a font load that arrives afterwards', async () => {
    stubObserver();
    let loaded: () => void = () => {};
    Object.defineProperty(document, 'fonts', { configurable: true, value: { status: 'loading', ready: new Promise<void>((resolve) => (loaded = resolve)) } });
    layOut(440);
    const { unmount } = mounted();
    unmount();
    expect(observers[0].disconnect).toHaveBeenCalled();
    const spy = vi.mocked(HTMLElement.prototype.getBoundingClientRect);
    spy.mockClear();
    loaded();
    await Promise.resolve();
    expect(spy).not.toHaveBeenCalled();
  });

  it('measures again once the fonts have loaded', async () => {
    let loaded: () => void = () => {};
    Object.defineProperty(document, 'fonts', { configurable: true, value: { status: 'loading', ready: new Promise<void>((resolve) => (loaded = resolve)) } });
    layOut(440);
    mounted();
    expect(widthOf('status')).toBe(60);
    vi.restoreAllMocks();
    layOut(520);
    loaded();
    await vi.waitFor(() => expect(widthOf('status')).toBe(22));
  });
});
