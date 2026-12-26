import { useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BackLayer } from '@/lib/backLayers';
import { LIGHTBOX, FOCUS } from '../config/shell';
import { STAGE_UNIT_PX } from '../config/stage';
import type { LightboxImage, ReadableElement, ReadableNote } from './BookActionsContext';
import { BookImage } from './elements/BookImage';
import { ElementViewer } from './ElementViewer';
import { NoteViewer, noteName, overflows, scrollNote } from './NoteViewer';

export type LightboxState = { origin?: HTMLElement } & ({ images: readonly LightboxImage[]; index: number } | { note: ReadableNote } | { readable: ReadableElement });

interface LightboxProps {
  state: LightboxState | null;
  onIndexChange(index: number): void;
  onClose(): void;
}

const BUTTON_CLASS =
  `inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--book-pop)] text-[var(--book-desk-ink)] shadow-[var(--book-shadow-pop)] ${FOCUS} disabled:opacity-40`;

const PHOTO_CLASS = 'rounded-[3px] object-contain shadow-[var(--book-shadow-pop)]';
const PHOTO_MAX: CSSProperties = { maxWidth: `min(${LIGHTBOX.maxImageVw}vw, ${LIGHTBOX.maxImagePx}px)`, maxHeight: `${LIGHTBOX.maxImageVh}vh` };

const roomFor = (ratio: number): CSSProperties => ({
  width: `min(${LIGHTBOX.maxImageVw}vw, ${LIGHTBOX.maxImagePx}px, ${(LIGHTBOX.maxImageVh * ratio).toFixed(2)}vh)`,
  aspectRatio: ratio,
});

function LightboxPhoto({ image, alt }: { image: LightboxImage; alt: string }) {
  const [settled, setSettled] = useState(!image.preview);
  const [room, setRoom] = useState<CSSProperties>();
  return (
    <div className="relative flex items-center justify-center [&>[data-placeholder]]:h-[40vh] [&>[data-placeholder]]:w-[min(80vw,28rem)]">
      {!settled && (
        <img
          data-testid="lightbox-preview"
          src={image.preview}
          alt=""
          className={PHOTO_CLASS}
          style={room ?? PHOTO_MAX}
          draggable={false}
          onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => {
            if (naturalHeight > 0 && Math.max(naturalWidth, naturalHeight) >= LIGHTBOX.scaledFromPx) setRoom(roomFor(naturalWidth / naturalHeight));
          }}
        />
      )}
      <BookImage
        src={image.url}
        alt={alt}
        className={settled ? PHOTO_CLASS : 'absolute inset-0 h-full w-full opacity-0'}
        style={settled ? PHOTO_MAX : undefined}
        draggable={false}
        onLoad={() => setSettled(true)}
        onError={() => setSettled(true)}
      />
    </div>
  );
}

export function Lightbox({ state, onIndexChange, onClose }: LightboxProps) {
  const { t } = useTranslation();
  const originRef = useRef<HTMLElement | undefined>(undefined);
  const closeRef = useRef<HTMLButtonElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  if (state) originRef.current = state.origin;
  if (!state) return null;

  const note = 'note' in state ? state.note : null;
  const readable = 'readable' in state ? state.readable : null;
  const reading = note !== null || readable !== null;
  const { images, index } = 'images' in state ? state : { images: [], index: 0 };
  const image = images[index];
  if (!reading && !image) return null;
  const many = images.length > 1;
  const name = readable ? readable.name : note ? noteName(note) || t('book.design.type.note') : t('book.lightbox.title');

  const onKeyDown = (event: KeyboardEvent) => {
    if (reading) return scrollNote(event, scrollerRef.current);
    if (event.key === 'ArrowRight' && index < images.length - 1) onIndexChange(index + 1);
    if (event.key === 'ArrowLeft' && index > 0) onIndexChange(index - 1);
  };

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[90] bg-black/80" />
        <Dialog.Content
          aria-describedby={undefined}
          onKeyDown={onKeyDown}
          onOpenAutoFocus={(event) => {
            if (!reading) return;
            event.preventDefault();
            closeRef.current?.focus();
          }}
          onKeyUp={(event) => {
            if (reading && event.key === ' ' && overflows(scrollerRef.current)) event.preventDefault();
          }}
          onCloseAutoFocus={(event) => {
            const origin = originRef.current;
            if (origin?.isConnected) {
              event.preventDefault();
              origin.focus({ preventScroll: true });
            }
          }}
          className="fixed inset-0 z-[90] flex items-center justify-center p-4 outline-none"
        >
          <Dialog.Title className="sr-only">{name}</Dialog.Title>
          <BackLayer />
          <div
            className="flex shrink-0 items-center justify-center"
            style={{ '--ju': `${STAGE_UNIT_PX}px` } as CSSProperties}
          >
            {readable ? (
              <ElementViewer readable={readable} scrollerRef={scrollerRef} />
            ) : note ? (
              <NoteViewer note={note} name={name} scrollerRef={scrollerRef} />
            ) : (
              <LightboxPhoto key={image.url} image={image} alt={image.label || name} />
            )}
          </div>
          {image?.label.trim() && (
            <p
              className="absolute inset-x-0 bottom-6 mx-auto max-w-[80vw] truncate text-center text-lg text-white"
              style={{ fontFamily: 'var(--font-hand)' }}
            >
              {image.label}
            </p>
          )}
          <Dialog.Close ref={closeRef} className={`${BUTTON_CLASS} absolute right-4 top-4`} aria-label={t('book.lightbox.close')}>
            <X aria-hidden="true" width={18} height={18} />
          </Dialog.Close>
          {many && (
            <>
              <button
                type="button"
                className={`${BUTTON_CLASS} absolute left-4 top-1/2 -translate-y-1/2`}
                aria-label={t('book.lightbox.prev')}
                disabled={index === 0}
                onClick={() => onIndexChange(index - 1)}
              >
                <ChevronLeft aria-hidden="true" width={20} height={20} />
              </button>
              <button
                type="button"
                className={`${BUTTON_CLASS} absolute right-4 top-1/2 -translate-y-1/2`}
                aria-label={t('book.lightbox.next')}
                disabled={index === images.length - 1}
                onClick={() => onIndexChange(index + 1)}
              >
                <ChevronRight aria-hidden="true" width={20} height={20} />
              </button>
              <span className="absolute left-1/2 top-5 -translate-x-1/2 rounded-full bg-black/55 px-3 py-1 font-numeric text-sm text-white">
                {t('book.lightbox.counter', { current: index + 1, total: images.length })}
              </span>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
