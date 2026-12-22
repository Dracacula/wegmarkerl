import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { BOOK_FRAME } from '../config/shell';
import { PAGE_H, PAGE_W } from '../config/stage';

export interface PooledLeaf {
  id: string;
  node: ReactNode;
}

/** One DOM node per page near the open one. A turn moves these nodes between the book and the turning sheet; it never builds a page again. */
export interface LeafHosts {
  of(id: string): HTMLElement;
  park(host: HTMLElement): void;
  setPark(el: HTMLElement | null): void;
  keepOnly(ids: ReadonlySet<string>): void;
}

function createHosts(): LeafHosts {
  const hosts = new Map<string, HTMLElement>();
  let parking: HTMLElement | null = null;
  return {
    of: (id) => {
      let host = hosts.get(id);
      if (!host) {
        host = document.createElement('div');
        host.style.display = 'contents';
        hosts.set(id, host);
      }
      return host;
    },
    park: (host) => {
      if (parking) parking.appendChild(host);
      else host.remove();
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

/** The place a pooled page is shown at. A page can be shown in one slot only, so the lifted copy of an open page has its own id. */
export function LeafSlot({ hosts, id }: { hosts: LeafHosts; id: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const slot = ref.current;
    if (!slot) return;
    const host = hosts.of(id);
    slot.appendChild(host);
    return () => {
      if (host.parentNode === slot) hosts.park(host);
    };
  }, [hosts, id]);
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

/** Holds the pages. Render it after every `LeafSlot`. While `frozen`, pages already built keep their last content, so a turn renders none of them. */
export function LeafPool({ hosts, leaves, frozen }: { hosts: LeafHosts; leaves: readonly PooledLeaf[]; frozen: boolean }) {
  const last = useRef<ReadonlyMap<string, ReactNode>>(new Map());
  const shown = leaves.map(({ id, node }) => ({ id, node: frozen && last.current.has(id) ? last.current.get(id) : node }));
  useLayoutEffect(() => {
    last.current = new Map(shown.map((leaf) => [leaf.id, leaf.node]));
  });
  return (
    <>
      <Parking hosts={hosts} leaves={shown} />
      {shown.map((leaf) => createPortal(leaf.node, hosts.of(leaf.id), leaf.id))}
    </>
  );
}
