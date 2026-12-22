import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { PHOTO_FIT } from '../config/photoFit';
import type { Point2D } from '../domain/geometry';
import { centreFit, panFit, zoomFit, type PhotoFit, type Size } from '../domain/photoFit';

interface Options {
  /** The part of the frame the photo shows through: every distance is measured against it. */
  openingRef: RefObject<HTMLDivElement | null>;
  boxRef: RefObject<HTMLDivElement | null>;
  /** The photo's width over its height. */
  ratio: number;
  /** Shape of the opening while it has no size yet. */
  openingRatio: number;
  fit: PhotoFit;
  onFit(fit: PhotoFit): void;
}

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** One finger or the mouse moves the photo, two fingers zoom it; arrows, plus, minus and 0 do the same from the keyboard. */
export function useFitGestures({ openingRef, boxRef, ratio, openingRatio, fit, onFit }: Options) {
  const pointers = useRef(new Map<number, Point2D>());
  const [moving, setMoving] = useState(false);
  const live = useRef({ ratio, fit, onFit });
  live.current = { ratio, fit, onFit };

  const opening = (): Size => {
    const node = openingRef.current;
    return node?.clientWidth && node.clientHeight ? { w: node.clientWidth, h: node.clientHeight } : { w: openingRatio, h: 1 };
  };
  const apply = (next: PhotoFit) => {
    live.current.fit = next;
    live.current.onFit(next);
  };
  const zoomTo = (zoom: number, at?: Point2D) => apply(zoomFit(opening(), live.current.ratio, live.current.fit, zoom, at));
  const pan = (dx: number, dy: number) => apply(panFit(opening(), live.current.ratio, live.current.fit, dx, dy));
  const inOpening = ({ x, y }: Point2D): Point2D => {
    const rect = openingRef.current?.getBoundingClientRect();
    return { x: x - (rect?.left ?? 0), y: y - (rect?.top ?? 0) };
  };

  const wheel = useRef<(event: WheelEvent) => void>(() => {});
  wheel.current = (event) => {
    if (document.activeElement !== boxRef.current) return;
    event.preventDefault();
    zoomTo(live.current.fit.zoom * Math.exp(-event.deltaY * PHOTO_FIT.wheelRate), inOpening({ x: event.clientX, y: event.clientY }));
  };
  useEffect(() => {
    const node = boxRef.current;
    // React attaches wheel listeners as passive, which cannot keep the dialog from scrolling.
    const onWheel = (event: WheelEvent) => wheel.current(event);
    node?.addEventListener('wheel', onWheel, { passive: false });
    return () => node?.removeEventListener('wheel', onWheel);
  }, [boxRef]);

  const release = (event: PointerEvent<HTMLElement>) => {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size === 0) setMoving(false);
  };

  return {
    moving,
    zoomTo,
    opening,
    handlers: {
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        if (event.button !== 0 || pointers.current.size === 2) return;
        event.currentTarget.setPointerCapture?.(event.pointerId);
        pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        setMoving(true);
      },
      onPointerMove: (event: PointerEvent<HTMLElement>) => {
        const before = pointers.current.get(event.pointerId);
        if (!before) return;
        const now = { x: event.clientX, y: event.clientY };
        pointers.current.set(event.pointerId, now);
        const other = [...pointers.current].find(([id]) => id !== event.pointerId)?.[1];
        if (!other) return pan(now.x - before.x, now.y - before.y);
        const spread = (p: Point2D) => Math.max(1, Math.hypot(p.x - other.x, p.y - other.y));
        zoomTo((live.current.fit.zoom * spread(now)) / spread(before), inOpening({ x: (before.x + other.x) / 2, y: (before.y + other.y) / 2 }));
        pan((now.x - before.x) / 2, (now.y - before.y) / 2);
      },
      onPointerUp: release,
      onPointerCancel: release,
      onLostPointerCapture: release,
      onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        const arrow = ARROWS[event.key];
        if (arrow) {
          const size = opening();
          const share = event.shiftKey ? PHOTO_FIT.nudgeLarge : PHOTO_FIT.nudge;
          pan(arrow[0] * share * size.w, arrow[1] * share * size.h);
        } else if (event.key === '+' || event.key === '=') zoomTo(live.current.fit.zoom + PHOTO_FIT.keyStep);
        else if (event.key === '-') zoomTo(live.current.fit.zoom - PHOTO_FIT.keyStep);
        else if (event.key === '0') apply(centreFit());
        else return;
        event.preventDefault();
      },
    },
  };
}
