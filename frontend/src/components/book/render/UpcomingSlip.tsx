import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { TFunction } from 'i18next';
import { Clock, EyeOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FOCUS, SLIPS } from '../config/shell';
import { placeTooltip } from '../domain/tooltipPlacement';

export type SlipKind = 'starts' | 'share';

interface Props {
  kind: SlipKind;
  title: string;
  days: number;
  interactive: boolean;
}

const PAPER = {
  background: 'var(--book-paper-warm)',
  boxShadow: '0 0 0 1px var(--book-desk-line), 0 -2px 5px -1px rgb(20 16 8/.2)',
} as const;
const SLIP = 'flex min-w-0 items-start gap-[7px] whitespace-nowrap pl-3 pr-3 pt-1.5 text-[12.5px] leading-[18px] text-[var(--book-ink-2)]';

function slipParts(kind: SlipKind, title: string, days: number, t: TFunction) {
  const Icon = kind === 'starts' ? Clock : EyeOff;
  const full = kind === 'starts' ? `${t('book.upcoming.starts', { title, count: days })} ${t('book.upcoming.drafts')}` : t('book.upcoming.share');
  const style = { ...PAPER, height: SLIPS.h, borderRadius: '3px 3px 0 0' };
  const icon = <Icon aria-hidden="true" width={15} height={15} className="mt-[1.5px] shrink-0 text-[var(--book-brass-ink)]" />;
  return { full, style, icon };
}

function focusVisible(element: HTMLElement): boolean {
  try {
    return element.matches(':focus-visible');
  } catch {
    return true;
  }
}

export function UpcomingSlip({ interactive, ...slip }: Props) {
  return interactive ? <SlipButton {...slip} /> : <SlipNote {...slip} />;
}

function SlipNote({ kind, title, days }: Omit<Props, 'interactive'>) {
  const { t } = useTranslation();
  const { full, style, icon } = slipParts(kind, title, days, t);
  return (
    <span data-testid={`upcoming-${kind}`} className={SLIP} style={style}>
      {icon}
      <span className="min-w-0 truncate">
        {kind === 'starts' ? (
          <>
            <b className="font-semibold text-[var(--book-ink)]">{t('book.upcoming.starts', { title, count: days })}</b> {t('book.upcoming.drafts')}
          </>
        ) : (
          full
        )}
      </span>
    </span>
  );
}

/** Mounted while open, so each opening is measured afresh. */
function SlipTooltip({ id, anchor, text }: { id: string; anchor: RefObject<HTMLButtonElement | null>; text: string }) {
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const tooltip = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const button = anchor.current;
    const bubble = tooltip.current;
    if (!button || !bubble) return;
    const box = bubble.getBoundingClientRect();
    setPlace(
      placeTooltip({
        anchor: button.getBoundingClientRect(),
        size: { w: box.width, h: box.height },
        viewport: { w: window.innerWidth, h: window.innerHeight },
        gap: SLIPS.tooltip.gap,
        margin: SLIPS.tooltip.margin,
      })
    );
  }, [anchor]);

  return createPortal(
    <span
      ref={tooltip}
      id={id}
      role="tooltip"
      className="fixed z-50 w-max rounded-md px-2.5 py-1.5 text-[12.5px] leading-[1.35] text-[var(--book-ink)]"
      style={{
        left: place?.left ?? 0,
        top: place?.top ?? 0,
        maxWidth: SLIPS.tooltip.maxWidth,
        visibility: place ? 'visible' : 'hidden',
        background: 'var(--book-pop)',
        boxShadow: '0 0 0 1px var(--book-desk-line), 0 4px 10px -3px rgb(40 30 10/.3)',
      }}
    >
      {text}
    </span>,
    document.body
  );
}

function SlipButton({ kind, title, days }: Omit<Props, 'interactive'>) {
  const { t } = useTranslation();
  const { full, style, icon } = slipParts(kind, title, days, t);
  const tooltipId = useId();
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const lastPointer = useRef('');

  const open = pinned || hovered || focused;
  const hide = () => {
    setPinned(false);
    setHovered(false);
    setFocused(false);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hide();
    };
    const onPress = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) hide();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPress);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPress);
    };
  }, [open]);

  const byMouse = (event: { pointerType: string }) => event.pointerType === 'mouse';
  return (
    <span ref={root} className="relative flex" onPointerEnter={(e) => byMouse(e) && setHovered(true)} onPointerLeave={(e) => byMouse(e) && setHovered(false)}>
      <button
        ref={button}
        type="button"
        data-testid={`upcoming-${kind}`}
        data-turn-through="true"
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        onPointerDown={(event) => {
          lastPointer.current = event.pointerType;
        }}
        onClick={() => {
          const mouse = lastPointer.current === 'mouse';
          lastPointer.current = '';
          if (open && !mouse) hide();
          else setPinned(true);
        }}
        onFocus={(event) => setFocused(focusVisible(event.currentTarget))}
        onBlur={hide}
        className={`${SLIP} cursor-pointer border-0 ${FOCUS}`}
        style={style}
      >
        {icon}
        <b className="font-semibold text-[var(--book-ink)]">{kind === 'starts' ? t('book.upcoming.startsShort', { count: days }) : t('book.upcoming.shareShort')}</b>
      </button>
      {open && <SlipTooltip id={tooltipId} anchor={button} text={full} />}
    </span>
  );
}
