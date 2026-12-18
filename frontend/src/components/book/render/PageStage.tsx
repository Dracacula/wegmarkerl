import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { JournalTripDto } from '@/lib/types';
import { PAGE_H, PAGE_W, STAGE_UNIT_PX } from '../config/stage';
import type { BookLeaf } from '../domain/bookSequence';
import { findLayout } from '../domain/catalog';
import type { JournalElement, JournalPageDocV2 } from '../domain/chapterDocument';
import { Folio, PageHeader, UpcomingMark } from './PageChrome';
import { PageRenderContext, type ElementPatcher, type StageMode } from './PageRenderContext';
import { viewFor } from './elements/registry';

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

const isTextField = (target: EventTarget) => target instanceof HTMLElement && target.matches('input, textarea, [contenteditable="true"], [contenteditable=""]');

/** One renderer for read, design and share: mode toggles interactivity and placeholders, never geometry. */
export function PageStage({ page, leaf, trip, today, mode, shareToken, overlay, selectedId, onPatchElement }: PageStageProps) {
  const { i18n } = useTranslation();
  const layout = findLayout(page?.layoutId);
  const elements = useMemo(
    () => [...(page?.elements ?? [])].sort((a, b) => a.zIndex - b.zIndex),
    [page?.elements]
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const context = useMemo(() => ({ upcoming: leaf.upcoming }), [leaf.upcoming]);

  const patcherFor = (elementId: string): ElementPatcher | undefined =>
    onPatchElement ? (fn) => onPatchElement(elementId, fn) : undefined;

  return (
    <div
      data-testid="book-page"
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
          className="absolute inset-0 overflow-hidden"
          style={{ background: 'var(--book-grain), var(--book-paper)' }}
        >
          <PageHeader page={page} trip={trip} locale={i18n.language} upcoming={leaf.upcoming} />
          {leaf.upcoming && <UpcomingMark />}

          {elements.map((element) => {
            const View = viewFor(element.type);
            const slotKnown = element.slotId !== undefined && layout?.slots.some((s) => s.id === element.slotId);
            return (
              <div
                key={element.id}
                data-testid={`book-element-${element.id}`}
                data-element-id={element.id}
                data-element-type={element.type}
                data-slot-id={slotKnown ? element.slotId : undefined}
                data-locked={element.locked ? 'true' : undefined}
                className="absolute"
                onFocusCapture={(e) => isTextField(e.target) && setEditingId(element.id)}
                onBlurCapture={(e) => isTextField(e.target) && setEditingId((id) => (id === element.id ? null : id))}
                style={{
                  left: `${element.x}%`,
                  top: `${element.y}%`,
                  width: `${element.w}%`,
                  height: `${element.h}%`,
                  zIndex: element.zIndex,
                  transform: element.rotation ? `rotate(${element.rotation}deg)` : undefined,
                  touchAction: mode === 'design' && element.id === selectedId && editingId !== element.id ? 'none' : undefined,
                }}
              >
                <View
                  element={element}
                  trip={trip}
                  today={today}
                  mode={mode}
                  shareToken={shareToken}
                  onPatch={mode === 'share' ? undefined : patcherFor(element.id)}
                />
              </div>
            );
          })}

          {leaf.number !== null && <Folio number={leaf.number} />}
        </div>
      </PageRenderContext.Provider>
      {overlay}
    </div>
  );
}
