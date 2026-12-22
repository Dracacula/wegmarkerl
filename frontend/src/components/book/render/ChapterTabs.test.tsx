import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import { DIVIDER_STYLES, PHONE_FLAGS } from '../config/chapterTabs';
import { BOOK_FRAME, BOOK_LAYERS, TABS } from '../config/shell';
import type { TabItem } from '../domain/bookNavigation';
import { ChapterEdgeBand } from './ChapterEdgeBand';
import { ChapterTabs } from './ChapterTabs';
import { PhoneChapterFlags } from './PhoneChapterFlags';

beforeAll(() => setAppLocale('en'));

const items: TabItem[] = [
  { key: 'contents', kind: 'contents', label: 'Contents', active: false },
  { key: 'a', kind: 'chapter', tripId: 'a', label: 'Lofoten in June, north of everything', active: true, colour: 'navy', divider: 'index' },
  { key: 'b', kind: 'chapter', tripId: 'b', label: 'Tuscany', active: false, colour: 'oxblood', divider: 'folder' },
  { key: 'c', kind: 'chapter', tripId: 'c', label: 'Kyoto', active: false, colour: 'sand', divider: 'flag' },
];

describe('fore-edge chapter tabs', () => {
  const mount = () => render(<ChapterTabs items={items} hidden={0} onSelect={vi.fn()} onMore={vi.fn()} />);

  it('a chapter tab takes its colour and lettering from the tab tokens, Contents stays paper', () => {
    mount();
    const [lofoten, tuscany] = screen.getAllByTestId('chapter-tab');
    expect(lofoten.style.background).toContain('--book-tab-navy');
    expect(lofoten.style.color).toContain('--book-tab-navy-ink');
    expect(tuscany.style.background).toContain('--book-tab-oxblood');
    expect(screen.getByTestId('contents-tab').style.background).toContain('--book-paper');
  });

  it('each divider draws its own shape', () => {
    mount();
    const [index, folder, flag] = screen.getAllByTestId('chapter-tab');
    expect(index.style.borderRadius).toBe(DIVIDER_STYLES.index.radius);
    expect(index.style.clipPath).toBe('');
    expect(folder.style.clipPath).toContain('polygon');
    expect(flag.style.clipPath).toContain('polygon');
    expect(folder.style.clipPath).not.toBe(flag.style.clipPath);
    expect(flag.dataset.divider).toBe('flag');
  });

  it('the open chapter is told apart from the others by more than its colour', () => {
    mount();
    const [open, other] = screen.getAllByTestId('chapter-tab');
    expect(open).toHaveAttribute('aria-current', 'true');
    expect(other).not.toHaveAttribute('aria-current');
    expect(open.style.boxShadow).not.toBe(other.style.boxShadow);
  });

  it.each(['contents', 'a', 'b', 'c'])('keeps every box the same when %s is the open tab', (key) => {
    const boxes = (active: string) => {
      const { unmount } = render(<ChapterTabs items={items.map((i) => ({ ...i, active: i.key === active }))} hidden={0} onSelect={vi.fn()} onMore={vi.fn()} />);
      const out = [...screen.getByTestId('contents-tab').parentElement!.querySelectorAll('button')].map((b) => b.style.padding);
      unmount();
      return out;
    };
    expect(boxes(key)).toEqual(boxes('none'));
  });

  it('draws the open mark outside the box, and as a shape shadow where the tab is clipped', () => {
    const open = (key: string) => {
      const { unmount } = render(<ChapterTabs items={items.map((i) => ({ ...i, active: i.key === key }))} hidden={0} onSelect={vi.fn()} onMore={vi.fn()} />);
      const tab = screen.getAllByRole('button').find((b) => b.getAttribute('aria-current') === 'true')!;
      const wrap = tab.parentElement as HTMLElement;
      const out = { shadow: tab.style.boxShadow, filter: wrap.style.filter };
      unmount();
      return out;
    };
    for (const key of ['contents', 'a']) {
      expect(open(key).shadow).toMatch(/^3px 0(px)? 0(px)? /);
      expect(open(key).shadow).not.toContain('inset');
    }
    expect(open('b').filter).toBe('drop-shadow(3px 0 0 var(--book-desk-ink))');
    expect(open('c').filter).toBe('drop-shadow(3px 0 0 var(--book-desk-ink))');
    expect(open('a').shadow).toContain('var(--book-desk-ink)');
  });

  it('a long label wraps to the configured number of lines and truncates, within the height bounds', () => {
    mount();
    const label = screen.getAllByTestId('chapter-tab')[0].querySelector('[data-tab-label]') as HTMLElement;
    expect(label.style.getPropertyValue('-webkit-line-clamp') || label.style.webkitLineClamp).toBe(String(TABS.labelLines));
    expect(screen.getAllByTestId('chapter-tab')[0].style.maxHeight).toBe(`${TABS.maxHeight}px`);
    expect(label).toHaveTextContent('Lofoten in June, north of everything');
  });

  it('keeps its accessible name and selects on click', () => {
    const onSelect = vi.fn();
    render(<ChapterTabs items={items} hidden={0} onSelect={onSelect} onMore={vi.fn()} />);
    const tab = screen.getByRole('button', { name: 'Chapter: Tuscany' });
    fireEvent.click(tab);
    expect(onSelect).toHaveBeenCalledWith(items[2]);
  });

  it('starts at the paper edge and tucks under the closed cover, like the markers over it', () => {
    const { rerender } = render(<ChapterTabs items={items} hidden={0} onSelect={vi.fn()} onMore={vi.fn()} />);
    const strip = screen.getByTestId('contents-tab').parentElement!;
    expect(strip.style.left).toBe(`calc(100% - ${BOOK_FRAME.margin}px)`);
    expect(strip.style.clipPath).toBe('');
    rerender(<ChapterTabs items={items} hidden={0} underCover onSelect={vi.fn()} onMore={vi.fn()} />);
    expect(strip.style.clipPath).toMatch(new RegExp(` ${BOOK_FRAME.margin}px\\)$`));
  });

  it('sits above the today ribbon, on the book layer for chapter tabs', () => {
    mount();
    expect(screen.getAllByTestId('chapter-tab')[0].parentElement!.style.zIndex).toBe(String(TABS.z));
    expect(TABS.z).toBe(BOOK_LAYERS.chapterTabs);
  });
});

describe('phone chapter flags', () => {
  it('folds the tabs to coloured flags on one strip with a 44 px target, and a tap opens the chapter list', () => {
    const onOpen = vi.fn();
    render(<PhoneChapterFlags items={items} onOpen={onOpen} />);
    const strip = screen.getByTestId('chapter-flags');
    expect(strip).toHaveAccessibleName('Chapters');
    expect(strip).toHaveAttribute('data-turn-through', 'true');
    expect(strip.style.width).toBe(`${PHONE_FLAGS.hit}px`);
    expect(screen.getAllByTestId('chapter-flag')).toHaveLength(items.length);
    expect(screen.getAllByTestId('chapter-flag')[1].style.background).toContain('--book-tab-navy');
    fireEvent.click(strip);
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it('reaches back to the paper edge, but not over the closed cover', () => {
    const { rerender } = render(<PhoneChapterFlags items={items} onOpen={vi.fn()} />);
    expect(screen.getAllByTestId('chapter-flag')[0].style.width).toContain(`${BOOK_FRAME.margin}px`);
    for (const flag of screen.getAllByTestId('chapter-flag')) expect(flag.style.clipPath).toMatch(/ 0(px)?\)$/);
    rerender(<PhoneChapterFlags items={items} underCover onOpen={vi.fn()} />);
    expect(screen.getAllByTestId('chapter-flag')[0].style.width).toBe(`${PHONE_FLAGS.width}px`);
  });

  describe('over an item near the page edge', () => {
    const mountOver = (mode: string, inert = false) => {
      const onOpen = vi.fn();
      render(
        <>
          <div data-testid="book-page" data-book-page="" data-mode={mode} data-page-id="p1">
            <div data-testid="item" data-element-id="e1" />
          </div>
          <PhoneChapterFlags items={items} onOpen={onOpen} inert={inert} />
        </>
      );
      const strip = screen.getByTestId('chapter-flags');
      document.elementsFromPoint = () => [strip, screen.getByTestId('item')];
      return { strip, onOpen };
    };
    const tap = (strip: HTMLElement) => {
      fireEvent.pointerDown(strip);
      fireEvent.click(strip, { detail: 1 });
    };
    afterEach(() => {
      delete (document as { elementsFromPoint?: unknown }).elementsFromPoint;
    });

    it('leaves a tap to the item in design mode, and still opens from the keyboard', () => {
      const { strip, onOpen } = mountOver('design');
      tap(strip);
      expect(onOpen).not.toHaveBeenCalled();
      fireEvent.click(strip, { detail: 0 });
      expect(onOpen).toHaveBeenCalledOnce();
    });

    it('opens the chapter list while reading', () => {
      const { strip, onOpen } = mountOver('read');
      tap(strip);
      expect(onOpen).toHaveBeenCalledOnce();
    });

    it('lets every press through while something is selected, so its handles and toolbar stay reachable', () => {
      expect(mountOver('design', true).strip.style.pointerEvents).toBe('none');
    });
  });
});

describe('chapter edge band', () => {
  it('draws the divider band in the chapter colour on the outer edge, one style per divider', () => {
    const { rerender } = render(<ChapterEdgeBand colour="navy" divider="index" side="right" />);
    const band = screen.getByTestId('chapter-edge-band');
    expect(band.style.right).toBe('0px');
    expect(band.style.background).toContain('--book-tab-navy');
    expect(band.dataset.divider).toBe('index');
    rerender(<ChapterEdgeBand colour="navy" divider="flag" side="left" />);
    expect(screen.getByTestId('chapter-edge-band').style.left).toBe('0px');
    expect(screen.getByTestId('chapter-edge-band').dataset.divider).toBe('flag');
    expect(screen.getByTestId('chapter-edge-band')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByTestId('chapter-edge-band').style.borderLeft).toContain('--book-tab-navy');
  });
});
