import type { CSSProperties } from 'react';
import { ARCHIVE_PAGE, type ArchiveSizes } from '../../config/archivePages';

/** One place for what is drawn and what is measured to fill the pages. */
export const archiveStyles = (sizes: ArchiveSizes) =>
  ({
    title: { fontFamily: 'var(--font-serif)', fontWeight: 500, fontSize: sizes.title, lineHeight: `${sizes.titleLine}px`, overflowWrap: 'anywhere', hyphens: 'manual' },
    aside: { fontFamily: 'var(--font-hand)', fontWeight: 400, fontSize: sizes.px(ARCHIVE_PAGE.asidePx), marginLeft: ARCHIVE_PAGE.gap },
    subtitle: { fontFamily: 'var(--font-hand)', fontSize: sizes.subtitle, lineHeight: `${sizes.subtitleLine}px`, hyphens: 'manual' },
    label: { fontFamily: 'var(--font-serif)', fontSize: sizes.text, whiteSpace: 'nowrap' },
    number: { fontFamily: 'var(--font-numeric)', fontWeight: 500, fontSize: sizes.number, whiteSpace: 'nowrap' },
  }) satisfies Record<string, CSSProperties>;
