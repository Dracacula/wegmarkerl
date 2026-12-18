import { useId, useState } from 'react';
import { Clock, EyeOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FOCUS, SLIPS } from '../config/shell';

export type SlipKind = 'starts' | 'share';

interface Props {
  kind: SlipKind;
  title: string;
  days: number;
  /** Reading on a spread: a note. Designing and on the phone: a short button that shows the full sentence. */
  interactive: boolean;
}

const PAPER = {
  background: 'var(--book-paper-warm)',
  boxShadow: '0 0 0 1px var(--book-desk-line), 0 -2px 5px -1px rgb(20 16 8/.2)',
} as const;
const SLIP = 'flex min-w-0 items-start gap-[7px] whitespace-nowrap pl-3 pr-3 pt-1.5 text-[12.5px] leading-[18px] text-[var(--book-ink-2)]';

/** One paper slip tucked under a page's top edge: when the chapter starts, or that share links skip it. */
export function UpcomingSlip({ kind, title, days, interactive }: Props) {
  const { t } = useTranslation();
  const tooltipId = useId();
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);

  const Icon = kind === 'starts' ? Clock : EyeOff;
  const full =
    kind === 'starts' ? `${t('book.upcoming.starts', { title, count: days })} ${t('book.upcoming.drafts')}` : t('book.upcoming.share');
  const style = { ...PAPER, height: SLIPS.h, borderRadius: '3px 3px 0 0' };
  const icon = <Icon aria-hidden="true" width={15} height={15} className="mt-[1.5px] shrink-0 text-[var(--book-brass-ink)]" />;

  if (!interactive) {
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

  const open = pinned || hovered || focused;
  const hide = () => {
    setPinned(false);
    setHovered(false);
    setFocused(false);
  };
  return (
    <span className="relative flex" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
      <button
        type="button"
        data-testid={`upcoming-${kind}`}
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        onClick={() => setPinned((current) => !current)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && open) {
            event.stopPropagation();
            hide();
          }
        }}
        className={`${SLIP} cursor-pointer border-0 ${FOCUS}`}
        style={style}
      >
        {icon}
        <b className="font-semibold text-[var(--book-ink)]">{kind === 'starts' ? t('book.upcoming.startsShort', { count: days }) : t('book.upcoming.shareShort')}</b>
      </button>
      {open && (
        <span
          id={tooltipId}
          role="tooltip"
          className="absolute top-0 z-[3] w-max max-w-[320px] rounded-md px-2.5 py-1.5 text-[12.5px] leading-[1.35] text-[var(--book-ink)]"
          style={{ left: 'calc(100% + 8px)', background: 'var(--book-pop)', boxShadow: '0 0 0 1px var(--book-desk-line), 0 4px 10px -3px rgb(40 30 10/.3)' }}
        >
          {full}
        </span>
      )}
    </span>
  );
}
