import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils';
import type { PhotoFrame as FrameId } from '../../domain/chapterDocument';
import { TapeStrip } from './TapeStrip';

const DECKLE_EDGE =
  'polygon(1% 0%, 6% 1.2%, 14% 0.2%, 23% 1.4%, 34% 0.3%, 46% 1.3%, 58% 0.2%, 70% 1.4%, 82% 0.3%, 93% 1.2%, 99% 0.2%, 100% 12%, 98.8% 26%, 99.8% 42%, 98.9% 58%, 100% 76%, 99% 98%, 90% 99.6%, 78% 98.5%, 65% 99.8%, 52% 98.7%, 38% 99.7%, 24% 98.5%, 12% 99.6%, 1% 98.4%, 0% 82%, 1.1% 64%, 0.2% 46%, 1.2% 28%, 0.1% 12%)';

export const CAPTION_STYLE = { fontSize: 'calc(2.9 * var(--ju))', fontFamily: 'var(--font-hand)' };

/** These frames are a print, light in both themes. The others leave the caption on the page. */
const onPrint = (frame: FrameId | undefined): boolean => frame === 'polaroid' || frame === 'deckle';

interface Props extends HTMLAttributes<HTMLDivElement> {
  frame: FrameId | undefined;
  openingRef?: Ref<HTMLDivElement>;
  caption?: ReactNode;
  children: ReactNode;
}

export function PhotoFrame({ frame, openingRef, caption, children, ...rest }: Props) {
  const polaroid = frame === 'polaroid';
  const deckle = frame === 'deckle';
  const captionInk = onPrint(frame) ? 'var(--book-print-ink)' : 'var(--book-ink-2)';
  return (
    <div
      {...rest}
      data-photo-frame={frame}
      className={cn(
        'relative flex h-full w-full flex-col',
        polaroid &&
          'rounded-[2px] border border-[var(--book-rule)] bg-[var(--book-print)] shadow-[var(--book-shadow-photo)]',
        frame === 'taped' && 'rounded-[2px] shadow-[var(--book-shadow-photo)]',
        deckle && 'border border-[var(--book-rule-strong)] bg-[var(--book-print)] shadow-[var(--book-shadow-photo)]',
        frame === 'clean' && 'overflow-hidden rounded-[calc(0.8*var(--ju))]'
      )}
      style={{
        padding: polaroid
          ? 'calc(1.3 * var(--ju)) calc(1.3 * var(--ju)) calc(2.4 * var(--ju))'
          : deckle
            ? 'calc(1.6 * var(--ju))'
            : undefined,
        clipPath: deckle ? DECKLE_EDGE : undefined,
      }}
    >
      {frame === 'taped' && <TapeStrip className="left-1/2 z-[2] h-[11%] w-[36%] -translate-x-1/2 -rotate-2" />}
      <div ref={openingRef} className="min-h-0 flex-1 overflow-hidden bg-[var(--book-paper-warm)]">
        {children}
      </div>
      {caption !== undefined && <div style={{ paddingTop: 'calc(0.9 * var(--ju))', paddingInline: 'calc(0.4 * var(--ju))', color: captionInk }}>{caption}</div>}
    </div>
  );
}

export const hasCaptionLine = (element: { frame?: FrameId; showCaption?: boolean; caption?: string }, editable: boolean): boolean =>
  element.showCaption !== false && (onPrint(element.frame) || editable || Boolean(element.caption?.trim()));
