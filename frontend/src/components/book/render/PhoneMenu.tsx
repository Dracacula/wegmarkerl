import { useRef, useState, type ReactNode } from 'react';
import { CalendarCheck, Check, Compass, Ellipsis, Globe2, LoaderCircle, Settings, Share2, SlidersHorizontal, TriangleAlert, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FOCUS, PHONE_CIRCLE } from '../config/shell';
import type { ChapterSurfaceName } from './ChapterSurfaceName';
import { ChapterSheet } from './ChapterSurface';
import type { SaveState } from './saveState';
import { OpenTripLink } from './OpenTripLink';
import { SHEET_ICON, SHEET_ROW } from './sheetRows';
import { chromeButtonStyle } from './chromeButtonStyle';
import { Initials } from './together/Initials';

export interface PhoneMenuChapter {
  share: boolean;
  settings: boolean;
  together?: { initials: readonly string[] };
  tripHref?: string;
  onOpen(surface: ChapterSurfaceName, returnFocusTo: HTMLElement | null): void;
}

interface Props {
  save: SaveState;
  design: boolean;
  failures: ReactNode;
  today?: { label: string; onOpen(): void };
  chapter?: PhoneMenuChapter;
  settings?(trigger: ReactNode): ReactNode;
}

const ICON_SIZE = 18;
const GROUP = 'mt-2 flex flex-col border-0 border-t border-solid border-[var(--book-rule)] pt-2';

function SaveRow({ save, failures, design }: Pick<Props, 'save' | 'failures' | 'design'>) {
  const { t } = useTranslation();
  if (save === 'saved' && !design) return null;
  if (save === 'failing') {
    return (
      <div data-testid="phone-menu-save" data-state={save} className="flex items-start gap-3 px-2 py-2.5">
        <TriangleAlert aria-hidden="true" width={ICON_SIZE} height={ICON_SIZE} className="mt-0.5 shrink-0 text-[var(--book-danger-ink)]" />
        <div className="min-w-0 flex-1">{failures}</div>
      </div>
    );
  }
  const saving = save === 'saving';
  const Icon = saving ? LoaderCircle : Check;
  return (
    <div data-testid="phone-menu-save" data-state={save} role="status" className="flex min-h-9 items-center gap-3 px-2 text-sm text-[var(--book-ink-3)]">
      <Icon aria-hidden="true" width={ICON_SIZE} height={ICON_SIZE} className={saving ? 'shrink-0 animate-spin text-[var(--book-brass-ink)] motion-reduce:animate-none' : 'shrink-0 text-[var(--book-green-ink)]'} />
      {t(saving ? 'book.saveStatus.saving' : 'book.saveStatus.saved')}
    </div>
  );
}

export function PhoneMenu({ save, design, failures, today, chapter, settings }: Props) {
  const { t } = useTranslation();
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const failed = save === 'failing';
  const label = t(failed ? 'book.menu.labelFailed' : 'book.menu.label');
  const close = () => setOpen(false);
  const choose = (surface: ChapterSurfaceName) => () => {
    close();
    chapter?.onOpen(surface, button.current);
  };
  const settingsRow = (
    <button type="button" data-testid="phone-menu-settings" className={SHEET_ROW}>
      <Settings aria-hidden="true" width={ICON_SIZE} height={ICON_SIZE} className={SHEET_ICON} />
      <span className="min-w-0 flex-1 break-words">{t('app.settings')}</span>
    </button>
  );

  return (
    <>
      <button
        ref={button}
        type="button"
        data-testid="phone-menu"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={() => setOpen(true)}
        className={`${PHONE_CIRCLE} ${FOCUS}`}
        style={chromeButtonStyle({ open, tintOpen: true })}
      >
        <Ellipsis aria-hidden="true" width={20} height={20} />
        {failed && <span data-testid="phone-menu-dot" aria-hidden="true" className="absolute right-0 top-0 size-2.5 rounded-full" style={{ background: 'var(--book-danger-ink)', boxShadow: '0 0 0 2px var(--book-pop)' }} />}
      </button>
      <ChapterSheet
        open={open}
        onOpenChange={setOpen}
        title={t('book.menu.title')}
        testId="phone-menu-sheet"
        className="max-h-[85dvh]"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          button.current?.focus();
        }}
      >
        <SaveRow save={save} design={design} failures={failures} />
        {(today || chapter?.share || chapter?.together || chapter?.settings || chapter?.tripHref) && (
          <div className="flex flex-col">
            {today && (
              <button
                type="button"
                data-testid="phone-menu-today"
                onClick={() => {
                  close();
                  today.onOpen();
                }}
                className={SHEET_ROW}
              >
                <CalendarCheck aria-hidden="true" width={ICON_SIZE} height={ICON_SIZE} className={SHEET_ICON} />
                <span className="min-w-0 flex-1 break-words">{today.label}</span>
              </button>
            )}
            {chapter?.share && (
              <button type="button" data-testid="phone-menu-share" onClick={choose('share')} className={SHEET_ROW}>
                <Share2 aria-hidden="true" width={ICON_SIZE} height={ICON_SIZE} className={SHEET_ICON} />
                <span className="min-w-0 flex-1 break-words">{t('book.share.button')}</span>
              </button>
            )}
            {chapter?.together && (
              <button type="button" data-testid="phone-menu-together" onClick={choose('together')} className={SHEET_ROW}>
                <Users aria-hidden="true" width={ICON_SIZE} height={ICON_SIZE} className={SHEET_ICON} />
                <span className="min-w-0 flex-1 break-words">{t('book.together.button')}</span>
                <Initials initials={chapter.together.initials} />
              </button>
            )}
            {chapter?.settings && (
              <button type="button" data-testid="phone-menu-chapter-settings" onClick={choose('settings')} className={SHEET_ROW}>
                <SlidersHorizontal aria-hidden="true" width={ICON_SIZE} height={ICON_SIZE} className={SHEET_ICON} />
                <span className="min-w-0 flex-1 break-words">{t('book.chapterSettings.button')}</span>
              </button>
            )}
            {chapter?.tripHref && <OpenTripLink href={chapter.tripHref} testId="phone-menu-open-trip" onNavigate={close} />}
          </div>
        )}
        <div className={GROUP}>
          <Link to="/atlas" data-testid="phone-menu-atlas" onClick={close} className={SHEET_ROW}>
            <Globe2 aria-hidden="true" width={ICON_SIZE} height={ICON_SIZE} className={SHEET_ICON} />
            <span className="min-w-0 flex-1 break-words">{t('nav.atlas')}</span>
          </Link>
          <Link to="/" data-testid="phone-menu-journal" onClick={close} className={SHEET_ROW}>
            <Compass aria-hidden="true" width={ICON_SIZE} height={ICON_SIZE} className={SHEET_ICON} />
            <span className="min-w-0 flex-1 break-words">{t('book.menu.trips')}</span>
          </Link>
          {settings?.(settingsRow)}
        </div>
      </ChapterSheet>
    </>
  );
}
