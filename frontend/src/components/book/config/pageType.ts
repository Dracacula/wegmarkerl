/** Smallest page type, in stage units (--ju = 1 % of the page width): 2 ju is ~11 px on the 1440 x 900 desktop spread. */
export const PAGE_TYPE = { floorJu: 2.0, kneeJu: 2.4, lowestAuthoredJu: 1.3 } as const;

/** The type size for an authored size in ju: sizes below the knee are lifted onto [floor, knee] in order, so small labels stay legible and the hierarchy holds. */
export function pageTypeJu(authoredJu: number): number {
  const { floorJu, kneeJu, lowestAuthoredJu } = PAGE_TYPE;
  if (authoredJu >= kneeJu) return authoredJu;
  const t = (Math.max(authoredJu, lowestAuthoredJu) - lowestAuthoredJu) / (kneeJu - lowestAuthoredJu);
  return Math.round((floorJu + t * (kneeJu - floorJu)) * 100) / 100;
}

/** CSS font-size for the stage: use for every text on a page that is set below the knee. */
export const pageType = (authoredJu: number): string => `calc(${pageTypeJu(authoredJu)} * var(--ju))`;

/** For a box that cuts long text: g, j and y of its last line reach below a tight line. The negative margin takes the room back, so nothing moves. More room, or a line height under 1.04 on several lines, lets the tips of the first hidden line show. */
export const DESCENDER_ROOM = { paddingBottom: '0.095em', marginBottom: '-0.095em' } as const;
