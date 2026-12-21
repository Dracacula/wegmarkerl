import { useRef, type CSSProperties, type KeyboardEvent } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LIGHTBOX } from '../config/shell';
import { STAGE_UNIT_PX } from '../config/stage';
import type { LightboxImage } from './BookActionsContext';
import { BookImage } from './elements/BookImage';

export interface LightboxState {
  images: readonly LightboxImage[];
  index: number;
  origin?: HTMLElement;
}

interface LightboxProps {
  state: LightboxState | null;
  onIndexChange(index: number): void;
  onClose(): void;
}

const BUTTON_CLASS =
  'inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--book-pop)] text-[var(--book-desk-ink)] shadow-[var(--book-shadow-pop)] outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)] disabled:opacity-40';

/** Radix traps focus and closes on Escape; focus goes back to the photo that opened it. */
export function Lightbox({ state, onIndexChange, onClose }: LightboxProps) {
  const { t } = useTranslation();
  const originRef = useRef<HTMLElement | undefined>(undefined);
  if (state) originRef.current = state.origin;
  if (!state) return null;

  const { images, index } = state;
  const image = images[index];
  if (!image) return null;
  const many = images.length > 1;

  const onKeyDown = (event: KeyboardEvent) => {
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
          onCloseAutoFocus={(event) => {
            const origin = originRef.current;
            if (origin?.isConnected) {
              event.preventDefault();
              origin.focus();
            }
          }}
          className="fixed inset-0 z-[90] flex items-center justify-center p-4 outline-none"
        >
          <Dialog.Title className="sr-only">{t('book.lightbox.title')}</Dialog.Title>
          <div
            className="flex items-center justify-center [&>[data-placeholder]]:h-[40vh] [&>[data-placeholder]]:w-[min(80vw,28rem)]"
            style={{ '--ju': `${STAGE_UNIT_PX}px` } as CSSProperties}
          >
            <BookImage
              src={image.url}
              alt={image.label || t('book.lightbox.title')}
              className="max-w-[min(92vw,1200px)] rounded-[3px] object-contain shadow-[var(--book-shadow-pop)]"
              style={{ maxHeight: `${LIGHTBOX.maxImageVh}vh` }}
              draggable={false}
            />
          </div>
          {image.label.trim() && (
            <p
              className="absolute inset-x-0 bottom-6 mx-auto max-w-[80vw] truncate text-center text-lg text-white"
              style={{ fontFamily: 'var(--font-hand)' }}
            >
              {image.label}
            </p>
          )}
          <Dialog.Close className={`${BUTTON_CLASS} absolute right-4 top-4`} aria-label={t('book.lightbox.close')}>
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
