import type { JournalElement } from '../domain/chapterTypes';
import { ChalkGuides } from './ChalkGuides';
import type { GuideStore } from './guideStore';
import { ItemTag, type ItemActions } from './ItemTag';
import { SelectionThread } from './SelectionThread';

interface Props {
  pageId: string;
  /** The selected item when it lives on this page. */
  selected: JournalElement | undefined;
  actions: ItemActions;
  guides: GuideStore;
}

/** Design tools drawn over one page. The layer itself never takes a pointer: only the pins, the knob and the tag do, so in-place editors keep working. */
export function DesignLayer({ pageId, selected, actions, guides }: Props) {
  return (
    <div data-testid="design-layer" className="pointer-events-none absolute inset-0" style={{ zIndex: 1000 }}>
      <ChalkGuides pageId={pageId} store={guides} />
      {selected && (
        <>
          <SelectionThread element={selected} />
          <ItemTag element={selected} actions={actions} />
        </>
      )}
    </div>
  );
}
