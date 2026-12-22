import { useTranslation } from 'react-i18next';
import { MARKER_STYLE } from '../config/markers';
import { BOOK_FRAME, BOOK_LAYERS, FOCUS, RIBBON } from '../config/shell';
import { PAGE_H, PAGE_W } from '../config/stage';
import { markerExtent, type MarkerLook } from '../domain/markerLooks';
import type { RibbonDrag } from './useRibbonDrag';

interface TodayRibbonControlProps {
  look: MarkerLook;
  /** The frame shows two pages. */
  spread: boolean;
  label: string;
  selected: boolean;
  onSelect(): void;
  handlers: RibbonDrag['handlers'];
}

/** While designing, on its own open page: the ribbon the marker layer draws is selected and moved sideways through this. */
export function TodayRibbonControl({ look, spread, label, selected, onSelect, handlers }: TodayRibbonControlProps) {
  const { t } = useTranslation();
  const { x, y, w, h } = markerExtent(look.marker);
  const pad = RIBBON.hitPad;
  return (
    <button
      type="button"
      data-today-ribbon=""
      data-testid="today-ribbon"
      data-turn-through="true"
      aria-label={`${t('book.markers.name.ribbon')}: ${label}`}
      aria-pressed={selected}
      onClick={onSelect}
      {...handlers}
      className={`absolute border-0 bg-transparent p-0 ${FOCUS}`}
      style={{ left: BOOK_FRAME.margin + (spread && look.side === 'right' ? PAGE_W : 0) + x - pad, top: BOOK_FRAME.margin + y, width: w + 2 * pad, height: Math.max(h, PAGE_H), zIndex: BOOK_LAYERS.todayRibbon, cursor: selected ? 'ew-resize' : 'default', touchAction: 'none' }}
    >
      <span aria-hidden="true" data-ribbon-hover="" className="pointer-events-none absolute" style={{ inset: `0 ${pad}px` }} />
      {selected && <span aria-hidden="true" data-testid="ribbon-frame" className="pointer-events-none absolute" style={{ inset: `-3px ${pad - 4}px`, border: MARKER_STYLE.frame, borderRadius: 3 }} />}
    </button>
  );
}
