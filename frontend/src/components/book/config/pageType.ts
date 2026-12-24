export const PAGE_TYPE = { floorJu: 2.0, kneeJu: 2.4, lowestAuthoredJu: 1.3 } as const;

export function pageTypeJu(authoredJu: number): number {
  const { floorJu, kneeJu, lowestAuthoredJu } = PAGE_TYPE;
  if (authoredJu >= kneeJu) return authoredJu;
  const t = (Math.max(authoredJu, lowestAuthoredJu) - lowestAuthoredJu) / (kneeJu - lowestAuthoredJu);
  return Math.round((floorJu + t * (kneeJu - floorJu)) * 100) / 100;
}

export const pageType = (authoredJu: number): string => `calc(${pageTypeJu(authoredJu)} * var(--ju))`;

/** Keeps g, j and y of the last line from being cut without moving anything. More room, or a line height under 1.04 on several lines, shows the tips of the first hidden line. */
export const DESCENDER_ROOM = { paddingBottom: '0.095em', marginBottom: '-0.095em' } as const;
