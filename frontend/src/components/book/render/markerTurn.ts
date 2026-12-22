import type { CSSProperties } from 'react';

/** One of the two looks a marker has while its sheet turns: as it lay before, or as it will lie after. */
export interface MarkerPose {
  clip?: string;
  transform?: string;
  opacity?: number;
}
export type MarkerPhase = 'from' | 'to';

export const MARKER_TURN_LAYER = 'data-marker-turn';
export const HIDDEN_POSE: MarkerPose = { opacity: 0 };

const names = (phase: MarkerPhase) => ({ clip: `--marker-${phase}-clip`, transform: `--marker-${phase}-transform`, opacity: `--marker-${phase}-opacity` });

/** The turning sheet writes the poses as variables, so its markers follow it without React rendering a frame. */
export const turnPoseStyle = (phase: MarkerPhase): CSSProperties => {
  const vars = names(phase);
  return { clipPath: `var(${vars.clip}, none)`, transform: `var(${vars.transform}, none)`, opacity: `var(${vars.opacity}, 1)`, transformOrigin: '0 0', backfaceVisibility: 'hidden' };
};

/** Finds the marker layer of the book this sheet turns in. */
export function markerPoser(sheet: Element): { pose(from: MarkerPose, to: MarkerPose): void; clear(): void } {
  const layer = sheet.closest('[data-testid="book-frame"]')?.querySelector<HTMLElement>(`[${MARKER_TURN_LAYER}]`);
  const write = (phase: MarkerPhase, pose: MarkerPose) => {
    for (const [key, name] of Object.entries(names(phase))) {
      const value = pose[key as keyof MarkerPose];
      if (value === undefined) layer?.style.removeProperty(name);
      else layer?.style.setProperty(name, String(value));
    }
  };
  return {
    pose: (from, to) => {
      write('from', from);
      write('to', to);
    },
    clear: () => {
      write('from', {});
      write('to', {});
    },
  };
}
