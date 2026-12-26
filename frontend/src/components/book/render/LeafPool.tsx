import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { BOOK_FRAME } from '../config/shell';
import { PAGE_H, PAGE_W } from '../config/stage';

export interface PooledLeaf {
  id: string;
  node: ReactNode;
}

export interface LeafHosts {
  of(id: string): HTMLElement;
  /** Puts a page into a slot. A lifted copy takes over how far the page it copies is scrolled. */
  show(slot: HTMLElement, id: string, copyOf?: string): HTMLElement;
  park(host: HTMLElement): void;
  setPark(el: HTMLElement | null): void;
  /** Once every page has its place: the ones that show nowhere go back to their top. */
  settle(): void;
  keepOnly(ids: ReadonlySet<string>): void;
}

const scrollersIn = (host: ParentNode, only = '') => [...host.querySelectorAll<HTMLElement>(`[data-fit-scroll="live"]${only}`)];
const SCROLLED = '[data-scrolled]';

/** The browser drops every scroll position inside a node that is moved. */
function move(host: HTMLElement, to: HTMLElement) {
  const tops = scrollersIn(host, SCROLLED).map((el) => [el, el.scrollTop] as const);
  to.appendChild(host);
  for (const [el, top] of tops) el.scrollTop = top;
}

function scrollAlike(copy: HTMLElement, original: HTMLElement) {
  if (scrollersIn(original, SCROLLED).length === 0) return;
  const copies = scrollersIn(copy);
  scrollersIn(original).forEach((el, i) => {
    if (copies[i]) copies[i].scrollTop = el.scrollTop;
  });
}

function createHosts(): LeafHosts {
  const hosts = new Map<string, HTMLElement>();
  let parking: HTMLElement | null = null;
  const of = (id: string) => {
    let host = hosts.get(id);
    if (!host) {
      host = document.createElement('div');
      host.style.display = 'contents';
      hosts.set(id, host);
    }
    return host;
  };
  return {
    of,
    show: (slot, id, copyOf) => {
      const host = of(id);
      move(host, slot);
      const original = copyOf === undefined ? undefined : hosts.get(copyOf);
      if (original) scrollAlike(host, original);
      return host;
    },
    park: (host) => {
      if (parking) move(host, parking);
      else host.remove();
    },
    settle: () => {
      if (parking) for (const el of scrollersIn(parking, SCROLLED)) el.scrollTop = 0;
    },
    setPark: (el) => {
      parking = el;
    },
    keepOnly: (ids) =>
      hosts.forEach((host, id) => {
        if (ids.has(id)) return;
        host.remove();
        hosts.delete(id);
      }),
  };
}

export function useLeafHosts(): LeafHosts {
  const ref = useRef<LeafHosts | null>(null);
  ref.current ??= createHosts();
  return ref.current;
}

/** A pooled page is one DOM node and shows in one slot only, so the lifted copy of an open page has its own id. */
export function LeafSlot({ hosts, id, copyOf }: { hosts: LeafHosts; id: string; copyOf?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const slot = ref.current;
    if (!slot) return;
    const host = hosts.show(slot, id, copyOf);
    return () => {
      if (host.parentNode === slot) hosts.park(host);
    };
  }, [hosts, id, copyOf]);
  return <div ref={ref} className="contents" />;
}

/** Runs before the effects of the pages after it, so a page that measures itself is already in the document. */
function Parking({ hosts, leaves }: { hosts: LeafHosts; leaves: readonly PooledLeaf[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    hosts.setPark(ref.current);
    return () => hosts.setPark(null);
  }, [hosts]);
  useLayoutEffect(() => {
    hosts.keepOnly(new Set(leaves.map((leaf) => leaf.id)));
    leaves.forEach((leaf) => {
      const host = hosts.of(leaf.id);
      if (!host.parentNode) hosts.park(host);
    });
  }, [hosts, leaves]);
  return (
    <div
      ref={ref}
      data-testid="book-parked"
      aria-hidden="true"
      inert
      className="pointer-events-none invisible absolute overflow-hidden"
      style={{ left: BOOK_FRAME.margin, top: BOOK_FRAME.margin, width: PAGE_W, height: PAGE_H, contain: 'strict' }}
    />
  );
}

/** Render after every `LeafSlot`. While `frozen`, built pages keep their content, so a turn renders none of them. */
export function LeafPool({ hosts, leaves, frozen }: { hosts: LeafHosts; leaves: readonly PooledLeaf[]; frozen: boolean }) {
  const last = useRef<ReadonlyMap<string, ReactNode>>(new Map());
  const shown = leaves.map(({ id, node }) => ({ id, node: frozen && last.current.has(id) ? last.current.get(id) : node }));
  useLayoutEffect(() => {
    last.current = new Map(shown.map((leaf) => [leaf.id, leaf.node]));
    hosts.settle();
  });
  return (
    <>
      <Parking hosts={hosts} leaves={shown} />
      {shown.map((leaf) => createPortal(leaf.node, hosts.of(leaf.id), leaf.id))}
    </>
  );
}
