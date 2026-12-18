import type { TFunction } from 'i18next';
import { Ellipsis, Pencil, Trash2, TriangleAlert, WandSparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogRoot, DialogTitle } from '@/components/ui';
import { Menu, MenuItem } from '@/components/ui/dropdown-menu';
import type { JournalTripDto } from '@/lib/types';
import { FILL_MODE_OPTIONS } from '../config/fillModes';
import { PAGE_FLAG } from '../config/shell';
import type { FillMode, JournalPageDocV2 } from '../domain/chapterTypes';
import { pageDialogLabel, pageFlagTitle } from './pageLabels';

const FOCUS = 'outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]';

export interface PageFlagData {
  page: JournalPageDocV2;
  number: number | null;
  trip: JournalTripDto;
  fillMode: FillMode;
}

interface MenuProps {
  page: JournalPageDocV2;
  /** Asks first; the dialog is `DeletePageDialog`. */
  onDelete(pageId: string): void;
  onFillMode(): void;
  size?: 'flag' | 'header';
}

/** The page's "…": delete for day and custom pages, the chapter's fill mode on the opener. */
export function PageMenu({ page, onDelete, onFillMode, size = 'flag' }: MenuProps) {
  const { t } = useTranslation();
  const opener = page.kind === 'opener';
  const header = size === 'header';
  return (
    <Menu
      align="end"
      trigger={
        <button
          type="button"
          data-testid="page-menu"
          aria-label={t('book.pages.options')}
          title={t('book.pages.options')}
          className={`grid shrink-0 place-items-center rounded-full border-0 bg-transparent p-0 text-[var(--book-desk-ink)] ${header ? 'size-9' : 'size-6 text-[var(--book-ink-3)]'} ${FOCUS}`}
        >
          <Ellipsis aria-hidden="true" width={header ? 20 : 16} height={header ? 20 : 16} />
        </button>
      }
    >
      {opener ? (
        <MenuItem onSelect={onFillMode}>
          <WandSparkles aria-hidden="true" width={16} height={16} />
          <span data-testid="page-fill-mode">{t('book.fill.menu')}</span>
        </MenuItem>
      ) : (
        <MenuItem tone="danger" onSelect={() => onDelete(page.id)}>
          <Trash2 aria-hidden="true" width={16} height={16} />
          <span data-testid="page-delete">{t('book.pages.delete.action')}</span>
        </MenuItem>
      )}
    </Menu>
  );
}

interface FlagProps {
  flag: PageFlagData;
  onDelete(pageId: string): void;
  onFillMode(): void;
}

/** The tab on a page's top edge in design mode (sheet b): where the page stands, who arranged it, and its menu. */
export function PageFlagMenu({ flag, onDelete, onFillMode }: FlagProps) {
  const { t } = useTranslation();
  const { page, number, fillMode } = flag;
  const mode = FILL_MODE_OPTIONS.find((option) => option.id === fillMode)!;
  const modeName = t(`book.fill.modes.${fillMode}.name`);
  const byUser = page.arrangedBy === 'user';
  const opener = page.kind === 'opener';
  const ModeIcon = mode.icon;

  return (
    <div
      data-testid="page-flag"
      data-page-id={page.id}
      data-arranged-by={page.arrangedBy}
      data-no-book-swipe="true"
      onPointerDown={(event) => event.stopPropagation()}
      className="flex items-center gap-2 whitespace-nowrap pb-1.5 pl-2.5 pr-1 text-xs text-[var(--book-ink-3)]"
      style={{
        height: PAGE_FLAG.h,
        borderRadius: '5px 5px 0 0',
        background: 'var(--book-grain), var(--book-paper-warm)',
        boxShadow: '0 0 0 1px var(--book-desk-line), 0 -2px 5px -1px rgb(20 16 8/.2)',
      }}
    >
      <b className="font-numeric text-[13px] font-semibold tracking-[0.02em] text-[var(--book-ink)]">{pageFlagTitle(page, t)}</b>
      {number !== null && <span>{t('book.pages.flagPage', { number })}</span>}
      {byUser && (
        <span className="inline-flex items-center gap-1 border-l border-[var(--book-rule-strong)] pl-2 text-[var(--book-brass-ink)]">
          <Pencil aria-hidden="true" width={12} height={12} />
          {t('book.pages.arrangedByYou')}
        </span>
      )}
      {opener ? (
        <button
          type="button"
          data-testid="fill-mode-chip"
          aria-label={t('book.fill.change', { mode: modeName })}
          onClick={onFillMode}
          className={`inline-flex items-center gap-1 border-0 border-l border-[var(--book-rule-strong)] bg-transparent py-0 pl-2 pr-1 text-xs text-[var(--book-ink-3)] ${FOCUS}`}
        >
          <ModeIcon aria-hidden="true" width={12} height={12} />
          {modeName}
        </button>
      ) : (
        !byUser && (
          <span className="inline-flex items-center gap-1 border-l border-[var(--book-rule-strong)] pl-2">
            <ModeIcon aria-hidden="true" width={12} height={12} />
            {modeName}
          </span>
        )
      )}
      {!opener && <PageMenu page={page} onDelete={onDelete} onFillMode={onFillMode} />}
    </div>
  );
}

interface DialogProps {
  flag: PageFlagData | null;
  onConfirm(pageId: string): void;
  onClose(): void;
}

function deleteTitle({ page, number, trip }: PageFlagData, t: TFunction): string {
  return page.kind === 'day'
    ? t('book.pages.delete.title', { page: number ?? '', label: pageDialogLabel(page, trip, t) })
    : t('book.pages.delete.titleBare', { page: number ?? '' });
}

/** What the page takes with it and what stays: deleting is always asked first. */
export function DeletePageDialog({ flag, onConfirm, onClose }: DialogProps) {
  const { t } = useTranslation();
  const page = flag?.page;
  const day = page?.kind === 'day';
  return (
    <DialogRoot open={flag !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent role="alertdialog" size="sm">
        <DialogHeader>
          <div className="min-w-0">
            <DialogTitle className="whitespace-normal break-words" style={{ fontFamily: 'var(--font-serif)', fontWeight: 500, fontSize: 21 }}>
              {flag && page ? deleteTitle(flag, t) : ''}
            </DialogTitle>
            <DialogDescription className="text-sm">{day ? t('book.pages.delete.bodyDay') : t('book.pages.delete.bodyCustom')}</DialogDescription>
          </div>
        </DialogHeader>
        {(day || (page?.elements.length ?? 0) > 0) && (
          <DialogBody hasFooter>
            <ul className="m-0 grid list-none gap-1.5 rounded-[10px] bg-[var(--surface-inset)] p-3.5 text-[13px]">
              {page && page.elements.length > 0 && (
                <li className="flex items-center gap-2">
                  <TriangleAlert aria-hidden="true" width={16} height={16} className="shrink-0" />
                  {t('book.pages.delete.items', { count: page.elements.length })}
                </li>
              )}
              {day && <li className="flex items-center gap-2">{t('book.pages.delete.restorable')}</li>}
            </ul>
          </DialogBody>
        )}
        <DialogFooter>
          <Button variant="ghost" data-testid="page-delete-cancel" onClick={onClose}>
            {t('book.pages.delete.keep')}
          </Button>
          <Button variant="danger" data-testid="page-delete-confirm" onClick={() => page && onConfirm(page.id)}>
            <Trash2 aria-hidden="true" width={16} height={16} />
            {t('book.pages.delete.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </DialogRoot>
  );
}
