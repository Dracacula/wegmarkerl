import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { LeafPool, LeafSlot, useLeafHosts } from './LeafPool';

const Page = ({ id }: { id: string }) => <div data-testid={id} data-fit-scroll="live" />;

/** `open` and `turning` name the pages in the two places a page can show in; the rest waits in the parking. */
function Book({ open, turning }: { open: string; turning?: string }) {
  const hosts = useLeafHosts();
  const [key, copy] = (turning ?? '').split('|');
  return (
    <>
      <div data-testid="open">
        <LeafSlot hosts={hosts} id={open} />
      </div>
      <div data-testid="turning">{turning && <LeafSlot key={turning} hosts={hosts} id={turning} copyOf={copy ? key : undefined} />}</div>
      <LeafPool hosts={hosts} leaves={['a', 'a|lifted', 'b'].map((id) => ({ id, node: <Page id={id} /> }))} frozen={false} />
    </>
  );
}

const scroller = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;

/** A browser drops the position of everything inside a node that is moved. */
function dropPositionsOnMove() {
  const append = Element.prototype.appendChild;
  Element.prototype.appendChild = function <T extends Node>(this: Element, node: T): T {
    const moved = node instanceof Element && node.isConnected;
    const result = append.call(this, node) as T;
    if (moved) (node as unknown as Element).querySelectorAll('[data-fit-scroll]').forEach((el) => (el.scrollTop = 0));
    return result;
  };
  return () => {
    Element.prototype.appendChild = append;
  };
}

let restore = () => {};
afterEach(() => {
  cleanup();
  restore();
});

function scrolled(top: number) {
  const view = render(<Book open="a" />);
  restore = dropPositionsOnMove();
  const el = scroller('a');
  el.scrollTop = top;
  el.dataset.scrolled = 'true';
  return view;
}

describe('a scrolled page', () => {
  it('is lifted as it stands', () => {
    scrolled(120).rerender(<Book open="a" turning="a|lifted" />);
    expect(scroller('a|lifted').scrollTop).toBe(120);
    expect(scroller('a').scrollTop).toBe(120);
  });

  it('keeps its position when it moves to another place of the book', () => {
    scrolled(120).rerender(<Book open="b" turning="a" />);
    expect(scroller('turning').contains(scroller('a'))).toBe(true);
    expect(scroller('a').scrollTop).toBe(120);
  });

  it('is back at the top once it was turned away', () => {
    const view = scrolled(120);
    view.rerender(<Book open="b" turning="a" />);
    view.rerender(<Book open="b" />);
    expect(scroller('book-parked').contains(scroller('a'))).toBe(true);
    expect(scroller('a').scrollTop).toBe(0);
  });
});
