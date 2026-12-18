import type { CSSProperties } from 'react';
import { RotateCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CORNER_HANDLES, DESIGN, NOTE_EDGE_HANDLES, type HandleId } from '../config/design';
import type { JournalElement } from '../domain/chapterTypes';

const CORNER_POS: Record<(typeof CORNER_HANDLES)[number], CSSProperties> = {
  nw: { left: DESIGN.pin.inset, top: DESIGN.pin.inset },
  ne: { right: DESIGN.pin.inset, top: DESIGN.pin.inset },
  sw: { left: DESIGN.pin.inset, bottom: DESIGN.pin.inset },
  se: { right: DESIGN.pin.inset, bottom: DESIGN.pin.inset },
};
const CORNER_CURSOR = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize' } as const;

const EDGE_POS: Record<(typeof NOTE_EDGE_HANDLES)[number], CSSProperties> = {
  n: { left: '50%', top: DESIGN.edgeHandle.inset, width: DESIGN.edgeHandle.lengthPx, height: DESIGN.edgeHandle.thicknessPx, marginLeft: -DESIGN.edgeHandle.lengthPx / 2 },
  s: { left: '50%', bottom: DESIGN.edgeHandle.inset, width: DESIGN.edgeHandle.lengthPx, height: DESIGN.edgeHandle.thicknessPx, marginLeft: -DESIGN.edgeHandle.lengthPx / 2 },
  w: { top: '50%', left: DESIGN.edgeHandle.inset, height: DESIGN.edgeHandle.lengthPx, width: DESIGN.edgeHandle.thicknessPx, marginTop: -DESIGN.edgeHandle.lengthPx / 2 },
  e: { top: '50%', right: DESIGN.edgeHandle.inset, height: DESIGN.edgeHandle.lengthPx, width: DESIGN.edgeHandle.thicknessPx, marginTop: -DESIGN.edgeHandle.lengthPx / 2 },
};

const { strokePx, dashPx, gapPx } = DESIGN.thread;
const stitch = (dir: '90deg' | '0deg') => `repeating-linear-gradient(${dir}, var(--book-thread) 0 ${dashPx}px, transparent ${dashPx}px ${dashPx + gapPx}px)`;
const THREAD_BG = [
  `${stitch('90deg')} top/100% ${strokePx}px no-repeat`,
  `${stitch('90deg')} bottom/100% ${strokePx}px no-repeat`,
  `${stitch('0deg')} left/${strokePx}px 100% no-repeat`,
  `${stitch('0deg')} right/${strokePx}px 100% no-repeat`,
].join(', ');

const PIN: CSSProperties = {
  position: 'absolute',
  width: DESIGN.pin.sizePx,
  height: DESIGN.pin.sizePx,
  borderRadius: '50%',
  background: 'var(--book-pin)',
  boxShadow: '0 0 0 .5px var(--book-brass-ink), 1px 2px 2px rgb(30 20 0/.45), 3px 5px 4px -2px rgb(30 20 0/.35)',
  pointerEvents: 'auto',
  touchAction: 'none',
};

function Hit() {
  return <span aria-hidden="true" className="absolute" style={{ inset: -DESIGN.pin.hitSlopPx }} />;
}

/** The selected item's stitched outline with four brass corner pins and a rotate knob; notes also get edge handles. */
export function SelectionThread({ element }: { element: JournalElement }) {
  const { t } = useTranslation();
  const handle = (id: HandleId) => ({ 'data-handle': id }) as const;
  return (
    <div
      data-testid="selection-thread"
      className="absolute [[data-carrying=true]_&]:invisible"
      style={{
        left: `${element.x}%`,
        top: `${element.y}%`,
        width: `${element.w}%`,
        height: `${element.h}%`,
        transform: element.rotation ? `rotate(${element.rotation}deg)` : undefined,
        pointerEvents: 'none',
        filter: 'drop-shadow(0 1px .5px rgb(30 20 0/.4))',
        background: THREAD_BG,
      }}
    >
      {CORNER_HANDLES.map((id) => (
        <span key={id} {...handle(id)} aria-label={t('book.design.handle.resize')} style={{ ...PIN, ...CORNER_POS[id], cursor: CORNER_CURSOR[id] }}>
          <Hit />
        </span>
      ))}
      {element.type === 'note' &&
        NOTE_EDGE_HANDLES.map((id) => (
          <span
            key={id}
            {...handle(id)}
            aria-label={t('book.design.handle.resize')}
            style={{ ...PIN, ...EDGE_POS[id], borderRadius: 4, cursor: id === 'n' || id === 's' ? 'ns-resize' : 'ew-resize' }}
          >
            <Hit />
          </span>
        ))}
      <span
        {...handle('rotate')}
        aria-label={t('book.design.handle.rotate')}
        className="grid place-items-center rounded-full text-[var(--book-on-brass)]"
        style={{
          position: 'absolute',
          left: '50%',
          top: 0,
          width: DESIGN.knob.sizePx,
          height: DESIGN.knob.sizePx,
          margin: `${-(DESIGN.knob.gapPx + DESIGN.knob.sizePx)}px 0 0 ${-DESIGN.knob.sizePx / 2}px`,
          background: 'var(--book-pin)',
          boxShadow: 'inset 0 1px 0 rgb(255 255 255/.45), 0 0 0 1px var(--book-brass-ink), 1px 3px 3px rgb(30 20 0/.4)',
          pointerEvents: 'auto',
          touchAction: 'none',
          cursor: 'grab',
        }}
      >
        <span aria-hidden="true" className="absolute" style={{ left: '50%', top: '100%', width: strokePx, height: DESIGN.knob.stemPx, marginLeft: -strokePx / 2, background: 'var(--book-thread)' }} />
        <RotateCw aria-hidden="true" width={13} height={13} />
      </span>
    </div>
  );
}
