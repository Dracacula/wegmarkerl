import { useState } from 'react';
import type { JournalTripDto } from '@/lib/types';
import type { JournalLayout } from '../domain/catalog';
import type { JournalElement } from '../domain/chapterDocument';
import { hasReadableContent } from '../domain/elementContent';
import { type ElementPatcher, type StageMode } from './PageRenderContext';
import { viewFor } from './elements/registry';

export interface ElementLayerProps {
  /** Already in stacking order. */
  elements: readonly JournalElement[];
  layout?: JournalLayout;
  trip: JournalTripDto;
  today: string;
  mode: StageMode;
  shareToken?: string;
  selectedId?: string;
  onPatchElement?: (elementId: string, fn: (cur: JournalElement) => JournalElement) => void;
}

const isTextField = (target: EventTarget) => target instanceof HTMLElement && target.matches('input, textarea, [contenteditable="true"], [contenteditable=""]');

/** The elements of a page in page percent, through the one set of element views. Chapter pages and the contents page both draw them here. Reading and sharing skip elements that are only an empty placeholder. */
export function ElementLayer({ elements, layout, trip, today, mode, shareToken, selectedId, onPatchElement }: ElementLayerProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const patcherFor = (elementId: string): ElementPatcher | undefined => (onPatchElement ? (fn) => onPatchElement(elementId, fn) : undefined);

  return (
    <>
      {elements.map((element) => {
        if (mode !== 'design' && !hasReadableContent(element)) return null;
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
            data-selected={mode === 'design' && element.id === selectedId ? 'true' : undefined}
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
            <View element={element} trip={trip} today={today} mode={mode} shareToken={shareToken} onPatch={mode === 'share' ? undefined : patcherFor(element.id)} />
          </div>
        );
      })}
    </>
  );
}
