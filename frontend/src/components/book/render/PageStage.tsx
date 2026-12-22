import { useMemo, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { JournalTripDto } from '@/lib/types';
import { PAGE_H, PAGE_W, STAGE_UNIT_PX } from '../config/stage';
import type { BookLeaf } from '../domain/bookSequence';
import { findLayout } from '../domain/catalog';
import type { JournalElement, JournalPageDocV2 } from '../domain/chapterDocument';
import { Folio, PageHeader, UpcomingMark } from './PageChrome';
import { ElementLayer } from './ElementLayer';
import { PageRenderContext, type StageMode } from './PageRenderContext';

export interface PageStageProps {
  page: JournalPageDocV2 | null;
  leaf: BookLeaf;
  trip: JournalTripDto;
  /** The server's date; never the browser clock. */
  today: string;
  mode: StageMode;
  shareToken?: string;
  overlay?: ReactNode;
  /** Design mode: only the selected item stops touch panning, and not while a text field inside it has focus. */
  selectedId?: string;
  /** Design mode only: the element's own edits (text typed on it, a ticked checklist item). */
  onPatchElement?: (elementId: string, fn: (cur: JournalElement) => JournalElement) => void;
}

/** One renderer for read, design and share: mode toggles interactivity and placeholders, never geometry. */
export function PageStage({ page, leaf, trip, today, mode, shareToken, overlay, selectedId, onPatchElement }: PageStageProps) {
  const { i18n } = useTranslation();
  const layout = findLayout(page?.layoutId);
  const elements = useMemo(
    () => [...(page?.elements ?? [])].sort((a, b) => a.zIndex - b.zIndex),
    [page?.elements]
  );
  const context = useMemo(() => ({ upcoming: leaf.upcoming }), [leaf.upcoming]);

  return (
    <div
      data-testid="book-page"
      data-book-page=""
      data-page-number={leaf.number ?? undefined}
      data-page-key={leaf.key}
      data-page-id={page?.id}
      data-trip-id={trip.tripId}
      data-page-kind={leaf.kind}
      data-mode={mode}
      data-upcoming={leaf.upcoming ? 'true' : 'false'}
      className="relative text-[var(--book-ink)]"
      style={
        {
          width: PAGE_W,
          height: PAGE_H,
          fontFamily: 'var(--font-serif)',
          '--ju': `${STAGE_UNIT_PX}px`,
        } as CSSProperties
      }
    >
      <PageRenderContext.Provider value={context}>
        <div
          className="absolute inset-0 isolate overflow-hidden"
          style={{ background: 'var(--book-grain), var(--book-paper)' }}
        >
          <PageHeader page={page} trip={trip} locale={i18n.language} upcoming={leaf.upcoming} />
          {leaf.upcoming && page?.kind !== 'day' && <UpcomingMark />}

          <ElementLayer elements={elements} layout={layout} trip={trip} today={today} mode={mode} shareToken={shareToken} selectedId={selectedId} onPatchElement={onPatchElement} />

          {leaf.number !== null && <Folio number={leaf.number} />}
        </div>
      </PageRenderContext.Provider>
      {overlay}
    </div>
  );
}
