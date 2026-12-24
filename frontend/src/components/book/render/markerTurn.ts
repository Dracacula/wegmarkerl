import type { CSSProperties } from 'react';
import { BOOK_FRAME_NODE } from '../selectors';

export interface MarkerPose {
  clip?: string;
  transform?: string;
  opacity?: number;
}
export type MarkerPhase = 'from' | 'to';

export const MARKER_TURN_LAYER = 'data-marker-turn';
export const MARKER_TURN_SLOT = 'data-marker-moving';
export const HIDDEN_POSE: MarkerPose = { opacity: 0 };

export const TURNING_SLOT_STYLE: CSSProperties = { transformOrigin: '0 0', backfaceVisibility: 'hidden' };

const applyPose = (slot: HTMLElement, { clip, transform, opacity }: MarkerPose) => {
  slot.style.clipPath = clip ?? '';
  slot.style.transform = transform ?? '';
  slot.style.opacity = opacity === undefined ? '' : String(opacity);
};

/** Poses go straight onto the travelling slots: inherited variables on the layer would restyle every marker on every frame. */
export function markerPoser(sheet: Element): { pose(from: MarkerPose, to: MarkerPose): void; clear(): void } {
  const layer = sheet.closest(BOOK_FRAME_NODE)?.querySelector<HTMLElement>(`[${MARKER_TURN_LAYER}]`);
  const posed = new Set<HTMLElement>();
  return {
    pose: (from, to) => {
      layer?.querySelectorAll<HTMLElement>(`[${MARKER_TURN_SLOT}]`).forEach((slot) => {
        posed.add(slot);
        applyPose(slot, slot.getAttribute(MARKER_TURN_SLOT) === 'from' ? from : to);
      });
    },
    clear: () => {
      posed.forEach((slot) => applyPose(slot, {}));
      posed.clear();
    },
  };
}
