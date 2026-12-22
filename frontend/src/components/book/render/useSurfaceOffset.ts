import { useRef, useState } from 'react';
import { SHARE_SURFACE } from '../config/sharing';
import { surfaceOffset } from '../domain/surfaceOffset';
import { LEAF } from '../selectors';


/** Measured as the surface opens, so it reflects the layout the reader is looking at. */
export function useSurfaceOffset(design: boolean) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [offset, setOffset] = useState<number>(SHARE_SURFACE.openFromHeaderGap);
  const measure = () => {
    const button = trigger.current;
    if (!button) return;
    const page = document.querySelector(LEAF);
    setOffset(surfaceOffset({ design, triggerBottom: button.getBoundingClientRect().bottom, pageTop: page ? page.getBoundingClientRect().top : null }));
  };
  return { trigger, offset, measure };
}
