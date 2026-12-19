import type { JournalTripDto } from '@/lib/types';
import type { JournalElement } from '../../domain/chapterDocument';
import type { ElementPatcher, StageMode } from '../PageRenderContext';

export interface ElementViewProps<T extends JournalElement = JournalElement> {
  element: T;
  trip: JournalTripDto;
  /** The server's date; upcoming is always decided against it. */
  today: string;
  mode: StageMode;
  shareToken?: string;
  onPatch?: ElementPatcher;
}

/** Text typed straight onto an element: design mode only, and never on a locked element. */
export function canEditInPlace(props: Pick<ElementViewProps, 'element' | 'mode' | 'onPatch'>): boolean {
  return props.mode === 'design' && props.onPatch !== undefined && !props.element.locked;
}

/** A change a reader may make without designing, such as ticking a checklist. Never on a share link. */
export function canInteract(props: Pick<ElementViewProps, 'element' | 'mode' | 'onPatch'>): boolean {
  return props.mode !== 'share' && props.onPatch !== undefined && !props.element.locked;
}

/** Text typed onto an element in reading mode too, by a reader who may edit the chapter. Never on a share link or a locked element. */
export function canEditText(props: Pick<ElementViewProps, 'element' | 'mode' | 'onPatch'>): boolean {
  return props.mode !== 'share' && props.onPatch !== undefined && !props.element.locked;
}

export function patcherFor<T extends JournalElement>(
  type: T['type'],
  onPatch: ElementPatcher | undefined
): (patch: Partial<T>) => void {
  return (patch) =>
    onPatch?.((cur) => (cur.type === type ? ({ ...cur, ...patch } as JournalElement) : cur));
}
