import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import type { JournalMarker } from '../domain/bookMarkers';
import type { BookLeaf } from '../domain/bookSequence';
import { TestMarkerLayer } from './markerLayer.testutil';

beforeAll(() => setAppLocale('en'));

const sequence = [{ key: 'cover', kind: 'cover' }, ...['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map((key) => ({ key, kind: 'day', tripId: 't' }))] as BookLeaf[];
const at = (index: number) => ({ openIndex: index, leaves: index === 0 ? { right: sequence[0] } : { left: sequence[index], right: sequence[index + 1] } });
const note = (pageId: string, extra: Partial<JournalMarker> = {}) =>
  ({ id: `n-${pageId}`, kind: 'sticky', anchor: { chapterTripId: 't', pageId }, x: 86, y: 10, w: 24, rotation: 0, text: `on ${pageId}`, tint: 'butter', ...extra }) as JournalMarker;
const ribbon = (pageId: string, offset = 40) => ({ id: `r-${pageId}`, kind: 'ribbon', anchor: { chapterTripId: 't', pageId }, edge: 'top', offset, colour: 'navy' }) as JournalMarker;
const markers = [note('p2'), note('p3', { x: -10 }), note('p4'), note('p6'), ribbon('p4')];
const nodes = () => [...document.querySelectorAll('[data-marker-slot="from"] [data-marker-id]')];

describe('the marker layer', () => {
  it('keeps one node per marker through turns, the closed cover and back', () => {
    const show = (props: object) => <TestMarkerLayer markers={markers} sequence={sequence} interactive={false} {...props} />;
    const { rerender } = render(show(at(1)));
    const before = nodes();
    expect(before).toHaveLength(markers.length);
    for (const props of [
      { ...at(1), turn: { to: 3, pivot: 'right' } },
      at(3),
      { ...at(3), turn: { to: 0, pivot: 'right' } },
      at(0),
      { ...at(0), leftVoid: true, turn: { to: 5, pivot: 'right' } },
      at(5),
    ]) {
      rerender(show(props));
      nodes().forEach((node, i) => expect(node).toBe(before[i]));
    }
  });

  it('a turn gives a second look to the markers of the turned sheet only', () => {
    render(<TestMarkerLayer markers={markers} sequence={sequence} interactive={false} {...at(1)} turn={{ to: 3, pivot: 'right' }} />);
    const landing = [...document.querySelectorAll('[data-marker-slot="to"] [data-marker-id]')].map((node) => node.getAttribute('data-marker-id'));
    expect(landing).toEqual(['n-p2', 'n-p3']);
  });

  describe('on a single page', () => {
    const show = (openIndex: number, to?: number) => <TestMarkerLayer markers={markers} sequence={sequence} mode="single" interactive={false} openIndex={openIndex} leaves={{ right: sequence[openIndex] }} turn={to === undefined ? null : { to, pivot: 'right' }} />;
    const slot = (id: string) => document.querySelector(`[data-marker-id="${id}"]`)!.closest<HTMLElement>('[data-marker-slot]')!;
    const clip = (id: string) => slot(id).querySelector<HTMLElement>('[data-marker-id]')!.parentElement!.style.clipPath;
    const moving = () => [...document.querySelectorAll('[data-marker-moving]')].map((node) => [node.querySelector('[data-marker-id]')!.getAttribute('data-marker-id'), node.getAttribute('data-marker-moving')]);

    it('the markers of the turned page leave with it, all others stay untouched', () => {
      const { rerender } = render(show(2));
      const later = clip('n-p4');
      rerender(show(2, 3));
      expect(moving()).toEqual([['n-p2', 'from']]);
      expect(clip('n-p4')).toBe(later);
      rerender(show(3));
      expect(clip('n-p2')).toBe('inset(50%)');
      expect(clip('n-p4')).toBe(later);
      expect(document.querySelector('[data-marker-slot="to"]')).toBeNull();
    });

    it('turning back brings them along with their page, in their own place and with their text', () => {
      const { rerender } = render(show(3));
      const left = slot('n-p2').style.left;
      rerender(show(3, 2));
      expect(moving()).toEqual([['n-p2', 'from']]);
      expect(clip('n-p2')).not.toBe('inset(50%)');
      expect(slot('n-p2').style.left).toBe(left);
      expect(slot('n-p2')).toHaveTextContent('on p2');
    });

    it('closing the book brings those of the read pages back with the cover, opening takes them away', () => {
      const { rerender } = render(show(5, 0));
      expect(moving()).toEqual([['n-p2', 'to'], ['n-p3', 'to'], ['n-p4', 'to'], ['r-p4', 'to']]);
      rerender(show(0, 5));
      expect(moving()).toEqual([['n-p2', 'from'], ['n-p3', 'from'], ['n-p4', 'from'], ['r-p4', 'from']]);
    });

    it('a page that is read offers no shortcut, a later one still does', () => {
      render(show(5));
      expect(document.querySelector('[data-marker-opens="n-p2"], [data-marker-opens="r-p4"]')).toBeNull();
      expect(document.querySelector('[data-marker-opens="n-p6"]')).not.toBeNull();
    });
  });

  it('what sticks out of a covered page opens that page, in Read and in Design', () => {
    for (const interactive of [false, true]) {
      const onOpen = vi.fn();
      const { unmount } = render(<TestMarkerLayer markers={markers} sequence={sequence} {...at(1)} interactive={interactive} onOpen={onOpen} />);
      fireEvent.click(document.querySelector('[data-marker-opens="n-p6"]')!);
      expect(onOpen).toHaveBeenCalledWith('p6');
      expect(document.querySelector('[data-marker-opens="n-p2"]')).toBeNull();
      unmount();
    }
  });

  it('a note that stays inside its page shows nowhere else', () => {
    render(<TestMarkerLayer markers={[note('p6', { x: 30, y: 40 })]} sequence={sequence} {...at(1)} />);
    expect(screen.queryByTestId('marker-press')).toBeNull();
  });

  it('gives a ribbon one stop for the keyboard although it sticks out twice', () => {
    render(<TestMarkerLayer markers={[ribbon('p4')]} sequence={sequence} {...at(1)} interactive={false} />);
    expect(screen.getAllByTestId('marker-press')).toHaveLength(2);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'open p4' })).toHaveAttribute('data-edge', 'bottom');
  });

  it('nothing opens while a page turns', () => {
    const onOpen = vi.fn();
    render(<TestMarkerLayer markers={markers} sequence={sequence} {...at(1)} turn={{ to: 3, pivot: 'right' }} onOpen={onOpen} />);
    fireEvent.click(document.querySelector('[data-marker-opens="n-p6"]')!);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('a read page shows its marker on the other side with a blank back', () => {
    render(<TestMarkerLayer markers={[note('p2')]} sequence={sequence} {...at(3)} interactive={false} />);
    expect(document.querySelector('[data-marker-slot]')).toHaveAttribute('data-marker-side', 'left');
    expect(screen.queryByText('on p2')).toBeNull();
  });

  it('names the page in a tip on hover', () => {
    render(<TestMarkerLayer markers={[note('p6')]} sequence={sequence} {...at(1)} interactive={false} />);
    fireEvent.pointerEnter(screen.getByTestId('marker-press'), { pointerType: 'mouse' });
    expect(within(screen.getByTestId('marker-tip')).getByText('open p6')).toBeInTheDocument();
    fireEvent.pointerLeave(screen.getByTestId('marker-press'));
    expect(screen.queryByTestId('marker-tip')).toBeNull();
  });

  it('presses follow what is seen: a covered note takes them before a covered tab, the nearer note before the farther', () => {
    const tab: JournalMarker = { id: 'tab-p6', kind: 'tab', anchor: { chapterTripId: 't', pageId: 'p6' }, edge: 'right', offset: 40, colour: 'navy' };
    render(<TestMarkerLayer markers={[tab, note('p4'), note('p6')]} sequence={sequence} {...at(1)} interactive={false} />);
    const order = (id: string) => Number(document.querySelector<HTMLElement>(`[data-marker-opens="${id}"]`)!.parentElement!.style.zIndex);
    expect(order(note('p6').id)).toBeGreaterThan(order('tab-p6'));
    expect(order(note('p4').id)).toBeGreaterThan(order(note('p6').id));
  });

  it('beside the page a press reaches no further out than the marker, so a chapter tab next to it keeps its own', () => {
    const tab: JournalMarker = { id: 'tab-p6', kind: 'tab', anchor: { chapterTripId: 't', pageId: 'p6' }, edge: 'right', offset: 40, colour: 'navy' };
    render(<TestMarkerLayer markers={[tab]} sequence={sequence} {...at(1)} interactive={false} />);
    const { left, width } = screen.getByTestId('marker-press').style;
    expect(width).toContain('24px');
    expect(left).toContain('492px - max(0px, 24px');
  });

  it('a marker of the open page lies over covered markers and their presses', () => {
    const tab = (pageId: string): JournalMarker => ({ id: `t-${pageId}`, kind: 'tab', anchor: { chapterTripId: 't', pageId }, edge: 'right', offset: 40, colour: 'navy' });
    render(<TestMarkerLayer markers={[tab('p2'), tab('p6'), note('p4')]} sequence={sequence} {...at(1)} interactive />);
    const own = Number(document.querySelector<HTMLElement>('[data-marker-id="t-p2"]')!.closest<HTMLElement>('[data-marker-slot]')!.style.zIndex);
    for (const press of screen.getAllByTestId('marker-press')) expect(own).toBeGreaterThan(Number(press.parentElement!.style.zIndex));
  });

  it('the keyboard reaches the shortcuts in page order', () => {
    render(<TestMarkerLayer markers={[note('p6'), note('p2'), note('p4')]} sequence={sequence} {...at(0)} interactive={false} />);
    expect(screen.getAllByTestId('marker-press').map((press) => press.dataset.markerOpens)).toEqual(['n-p2', 'n-p4', 'n-p6']);
  });

  it('a turn takes the tip away for good', () => {
    const show = (props: object) => <TestMarkerLayer markers={[note('p6')]} sequence={sequence} interactive={false} {...at(1)} {...props} />;
    const { rerender } = render(show({}));
    fireEvent.pointerEnter(screen.getByTestId('marker-press'), { pointerType: 'mouse' });
    rerender(show({ turn: { to: 3, pivot: 'right' } }));
    rerender(show(at(3)));
    expect(screen.queryByTestId('marker-tip')).toBeNull();
  });

  it('an item of the open page under a press area goes first while designing', () => {
    const onOpen = vi.fn();
    const Page = ({ mode }: { mode: string }) => (
      <>
        <div data-testid="book-page" data-book-page="" data-mode={mode}><i data-element-id="photo" /></div>
        <TestMarkerLayer markers={[note('p6')]} sequence={sequence} {...at(1)} interactive onOpen={onOpen} />
      </>
    );
    const { rerender } = render(<Page mode="design" />);
    document.elementsFromPoint = () => [screen.getByTestId('marker-press'), document.querySelector('[data-element-id]')!];
    const click = () => {
      fireEvent.pointerDown(screen.getByTestId('marker-press'));
      fireEvent.click(screen.getByTestId('marker-press'), { detail: 1 });
    };
    click();
    expect(onOpen).not.toHaveBeenCalled();
    rerender(<Page mode="read" />);
    click();
    expect(onOpen).toHaveBeenCalledTimes(1);
    delete (document as { elementsFromPoint?: unknown }).elementsFromPoint;
  });

  it('Escape takes the tip away while the pointer stays', () => {
    render(<TestMarkerLayer markers={[note('p6')]} sequence={sequence} {...at(1)} interactive={false} />);
    fireEvent.pointerEnter(screen.getByTestId('marker-press'), { pointerType: 'mouse' });
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByTestId('marker-tip')).toBeNull();
  });

  it('the today ribbon opens its page from the closed book and is no button on its own page', () => {
    const onOpen = vi.fn();
    const props = { markers: [], sequence, today: { leafKey: 'p3', colour: 'navy' }, interactive: false, onOpen };
    const { rerender } = render(<TestMarkerLayer {...props} {...at(0)} />);
    fireEvent.click(screen.getByTestId('today-ribbon'));
    expect(onOpen).toHaveBeenCalledWith('p3');
    expect(document.querySelector('[data-ribbon-colour="navy"]')).not.toBeNull();
    rerender(<TestMarkerLayer {...props} {...at(3)} />);
    expect(screen.queryByTestId('today-ribbon')).toBeNull();
    expect(screen.getByTestId('today-ribbon-band')).toBeInTheDocument();
  });
});
