import type { CSSProperties, RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { COVER_STYLE } from '../../config/frontMatter';
import { PHOTO_FIT } from '../../config/photoFit';
import { FOCUS } from '../../config/shell';
import type { PhotoElement } from '../../domain/chapterTypes';
import type { ElementRect } from '../../domain/geometry';
import { fitImageStyle, pictureIn, type PhotoFit, type Size } from '../../domain/photoFit';
import { CAPTION_STYLE, hasCaptionLine, PhotoFrame } from '../../render/elements/PhotoFrame';
import { CoverWindowStage, type CoverSubject } from '../CoverWindowStage';
import type { FitItem } from '../PhotoFitDialog';
import type { useFitGestures } from '../useFitGestures';

interface Props extends Pick<ReturnType<typeof useFitGestures>, 'moving' | 'opening' | 'handlers'> {
  boxRef: RefObject<HTMLDivElement | null>;
  openingRef: RefObject<HTMLDivElement | null>;
  item: FitItem;
  fit: PhotoFit;
  /** The photo's own size, once it has loaded. */
  photo?: Size;
  ratio: number;
  frameRatio: number;
  box?: ElementRect;
  element?: PhotoElement;
  cover?: CoverSubject;
  onPhoto(size: Size): void;
}

/** The photo in its frame, moved and zoomed by hand; what the frame cuts off shows faintly around it while moving. */
export function FitStage({ boxRef, openingRef, item, fit, photo, ratio, frameRatio, box, element, cover, moving, opening, handlers, onPhoto }: Props) {
  const { t } = useTranslation();
  const cutOff = (): CSSProperties => {
    const outer = boxRef.current?.getBoundingClientRect();
    const inner = openingRef.current?.getBoundingClientRect();
    if (!photo || !outer || !inner) return { display: 'none' };
    const p = pictureIn(opening(), ratio, fit);
    return { left: inner.left - outer.left + p.left, top: inner.top - outer.top + p.top, width: p.w, height: p.h, opacity: moving ? PHOTO_FIT.cutOffOpacity : 0 };
  };

  const pad = PHOTO_FIT.stagePaddingPx;
  const boxW = cover ? `${PHOTO_FIT.coverWindowShare * 100}cqw` : `min(100cqw - ${pad}px, (100cqh - ${pad}px) * ${frameRatio})`;
  const image = (
    <img
      key={item.id}
      data-testid="fit-image"
      src={item.src}
      alt={item.label}
      draggable={false}
      className="pointer-events-none block h-full w-full object-cover"
      style={fitImageStyle(fit)}
      onLoad={(e) => {
        const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
        if (w > 0 && h > 0) onPhoto({ w, h });
      }}
    />
  );

  return (
    <div className={`grid min-w-0 flex-1 overflow-hidden [container-type:size] sm:h-auto sm:min-h-[372px] ${cover ? 'h-[296px] items-end justify-items-center bg-[image:var(--book-weave)] bg-[var(--book-desk)] pb-3 sm:pb-6' : 'h-[248px] place-items-center bg-[var(--book-paper)]'}`}>
      <div
        ref={boxRef}
        data-testid="fit-photo"
        tabIndex={0}
        role="group"
        aria-label={t('book.photoFit.stage')}
        {...handlers}
        className={`relative flex-none touch-none select-none ${FOCUS} ${moving ? 'cursor-grabbing' : 'cursor-grab'}`}
        style={{ width: boxW, aspectRatio: frameRatio, '--ju': `calc(${boxW} / ${box?.w ?? 40})` } as CSSProperties}
      >
        {cover && <CoverWindowStage cover={cover} />}
        <img aria-hidden="true" alt="" src={item.src} draggable={false} className="pointer-events-none absolute max-w-none transition-opacity duration-[140ms] motion-reduce:transition-none" style={cutOff()} />
        <div className="absolute inset-0">
          {cover ? (
            <div ref={openingRef} className="relative h-full w-full overflow-hidden" style={{ boxShadow: COVER_STYLE.windowShadow }}>
              {image}
              <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ boxShadow: COVER_STYLE.windowInset }} />
            </div>
          ) : (
            <PhotoFrame
              frame={element ? element.frame : 'clean'}
              openingRef={openingRef}
              caption={element && hasCaptionLine(element, false) ? <p className="truncate text-center text-[var(--book-print-ink)]" style={CAPTION_STYLE}>{element.caption || '\u00a0'}</p> : undefined}
            >
              {image}
            </PhotoFrame>
          )}
        </div>
      </div>
    </div>
  );
}
