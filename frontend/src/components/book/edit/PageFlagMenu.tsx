import type { TFunction } from 'i18next';
import { ArrowLeft, ArrowRight, Check, Copy, Ellipsis, LayoutGrid, Pencil, Trash2, TriangleAlert, Undo2, WandSparkles, StickyNote } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, DialogContent, DialogDescription, DialogFooter, DialogRoot, DialogTitle } from '@/components/ui';
import { Menu, MenuItem, MenuSeparator } from '@/components/ui/dropdown-menu';
import type { JournalTripDto } from '@/lib/types';
import { FILL_MODE_OPTIONS } from '../config/fillModes';
import { FOCUS, PAGE_FLAG } from '../config/shell';
import type { FillMode, JournalPageDocV2 } from '../domain/chapterTypes';
import { deleteSummary, type DeleteSummary } from './deleteSummary';
import { pageDialogLabel, pageFlagTitle } from './pageLabels';

export interface PageCan {
  arrangeAgain: boolean;
  duplicate: boolean;
  moveEarlier: boolean;
  moveLater: boolean;
}

export interface PageFlagData {
  page: JournalPageDocV2;
  number: number | null;
  trip: JournalTripDto;
  fillMode: FillMode;
  can: PageCan;
}

export interface PageActions {
  changeLayout(pageId: string): void;
  arrangeAgain(pageId: string): void;
  duplicate(pageId: string): void;
  move(pageId: string, direction: -1 | 1): void;
  remove(pageId: string): void;
  fillMode(): void;
}

interface MenuProps {
  flag: PageFlagData;
  actions: PageActions;
  size?: 'flag' | 'header';
}

const ICON = 17;

function Item({ icon, children, ...rest }: { icon: React.ReactNode; children: React.ReactNode; onSelect(): void; disabled?: boolean; tone?: 'danger' }) {
  return (
    <MenuItem {...rest}>
      <span aria-hidden="true" className="grid shrink-0 place-items-center text-[var(--ink-muted)] [[data-highlighted]_&]:text-current">
        {icon}
      </span>
      {children}
    </MenuItem>
  );
}

export function PageMenu({ flag, actions, size = 'flag' }: MenuProps) {
  const { t } = useTranslation();
  const { page, can, fillMode } = flag;
  const header = size === 'header';
  const modeName = t(`book.fill.modes.${fillMode}.name`);
  return (
    <Menu
      align="end"
      trigger={
        <button
          type="button"
          data-testid="page-menu"
          aria-label={t('book.pages.options')}
          title={t('book.pages.options')}
          className={`grid shrink-0 place-items-center rounded-full border-0 bg-transparent p-0 ${header ? 'size-9 text-[var(--book-desk-ink)]' : 'size-7 text-[var(--book-ink-3)]'} ${FOCUS}`}
        >
          <Ellipsis aria-hidden="true" width={header ? 20 : 16} height={header ? 20 : 16} />
        </button>
      }
    >
      {page.kind === 'opener' ? (
        <Item icon={<WandSparkles width={ICON} height={ICON} />} onSelect={actions.fillMode}>
          <span data-testid="page-fill-mode">{t('book.fill.menu')}</span>
        </Item>
      ) : (
        <>
          <Item icon={<LayoutGrid width={ICON} height={ICON} />} onSelect={() => actions.changeLayout(page.id)}>
            <span data-testid="page-change-layout">{t('book.pages.menu.changeLayout')}</span>
          </Item>
          {can.arrangeAgain && (
            <Item icon={<WandSparkles width={ICON} height={ICON} />} onSelect={() => actions.arrangeAgain(page.id)}>
              <span data-testid="page-arrange-again">{t('book.pages.menu.arrangeAgain')}</span>
              <small className="ml-auto pl-3.5 text-[11.5px] text-[var(--ink-muted)]">{modeName}</small>
            </Item>
          )}
          <Item icon={<Copy width={ICON} height={ICON} />} disabled={!can.duplicate} onSelect={() => actions.duplicate(page.id)}>
            <span data-testid="page-duplicate">{t('book.pages.menu.duplicate')}</span>
          </Item>
          <Item icon={<ArrowLeft width={ICON} height={ICON} />} disabled={!can.moveEarlier} onSelect={() => actions.move(page.id, -1)}>
            <span data-testid="page-move-earlier">{t('book.pages.menu.moveEarlier')}</span>
          </Item>
          <Item icon={<ArrowRight width={ICON} height={ICON} />} disabled={!can.moveLater} onSelect={() => actions.move(page.id, 1)}>
            <span data-testid="page-move-later">{t('book.pages.menu.moveLater')}</span>
          </Item>
          <MenuSeparator />
          <MenuItem tone="danger" onSelect={() => actions.remove(page.id)}>
            <Trash2 aria-hidden="true" width={ICON} height={ICON} />
            <span data-testid="page-delete">{t('book.pages.delete.action')}</span>
          </MenuItem>
        </>
      )}
    </Menu>
  );
}

interface FlagProps {
  flag: PageFlagData;
  actions: PageActions;
}

const isLayoutless = (page: JournalPageDocV2) => page.kind !== 'opener' && !page.layoutId && page.elements.length === 0;

export function PageFlagMenu({ flag, actions }: FlagProps) {
  const { t } = useTranslation();
  const { page, number, fillMode } = flag;
  const mode = FILL_MODE_OPTIONS.find((option) => option.id === fillMode)!;
  const modeName = t(`book.fill.modes.${fillMode}.name`);
  const byUser = page.arrangedBy === 'user';
  const opener = page.kind === 'opener';
  const ModeIcon = mode.icon;
  const divider = 'border-0 border-l border-solid border-[var(--book-rule-strong)]';

  return (
    <div
      data-testid="page-flag"
      data-page-id={page.id}
      data-arranged-by={page.arrangedBy}
      data-no-book-swipe="true"
      onPointerDown={(event) => event.stopPropagation()}
      className="flex items-center gap-2 overflow-hidden whitespace-nowrap pb-1.5 pl-2.5 pr-1 text-xs text-[var(--book-ink-3)]"
      style={{
        height: PAGE_FLAG.h,
        borderRadius: '5px 5px 0 0',
        background: 'var(--book-grain), var(--book-paper-warm)',
        boxShadow: '0 0 0 1px var(--book-desk-line), 0 -2px 5px -1px rgb(20 16 8/.2)',
      }}
    >
      <b className="shrink-0 font-numeric text-[13px] font-semibold tracking-[0.02em] text-[var(--book-ink)]">{pageFlagTitle(page, t)}</b>
      {number !== null && <span className="shrink-0">{t('book.pages.flagPage', { number })}</span>}
      {opener && byUser && (
        <span className={`flex min-w-0 items-center gap-1 pl-2 text-[var(--book-brass-ink)] ${divider}`}>
          <Pencil aria-hidden="true" width={12} height={12} className="shrink-0" />
          <span className="truncate">{t('book.pages.arrangedByYou')}</span>
        </span>
      )}
      {opener ? (
        <button
          type="button"
          data-testid="fill-mode-chip"
          aria-label={t('book.fill.change', { mode: modeName })}
          onClick={actions.fillMode}
          className={`flex min-w-0 items-center gap-1 bg-transparent py-0 pl-2 pr-1 text-xs text-[var(--book-ink-3)] ${divider} ${FOCUS}`}
        >
          <ModeIcon aria-hidden="true" width={12} height={12} className="shrink-0" />
          <span className="truncate">{modeName}</span>
        </button>
      ) : isLayoutless(page) ? (
        <button
          type="button"
          data-testid="page-flag-empty"
          onClick={() => actions.changeLayout(page.id)}
          className={`flex min-w-0 items-center gap-1 bg-transparent py-0 pl-2 pr-1 text-xs text-[var(--book-brass-ink)] ${divider} ${FOCUS}`}
        >
          <LayoutGrid aria-hidden="true" width={12} height={12} className="shrink-0" />
          <span className="truncate">{t('book.pages.empty')}</span>
        </button>
      ) : byUser ? (
        <span className={`flex min-w-0 items-center gap-1 pl-2 text-[var(--book-brass-ink)] ${divider}`}>
          <Pencil aria-hidden="true" width={12} height={12} className="shrink-0" />
          <span className="truncate">{t('book.pages.arrangedByYou')}</span>
        </span>
      ) : (
        <span className={`flex min-w-0 items-center gap-1 pl-2 ${divider}`}>
          <ModeIcon aria-hidden="true" width={12} height={12} className="shrink-0" />
          <span className="truncate">{modeName}</span>
        </span>
      )}
      {!opener && <PageMenu flag={flag} actions={actions} />}
    </div>
  );
}

type DeleteTarget = Pick<PageFlagData, 'page' | 'number' | 'trip'>;

interface DialogProps {
  target: DeleteTarget | null;
  onConfirm(pageId: string): void;
  onClose(): void;
}

function deleteTitle({ page, number, trip }: DeleteTarget, t: TFunction): string {
  return page.kind === 'day'
    ? t('book.pages.delete.title', { page: number ?? '', label: pageDialogLabel(page, trip, t) })
    : t('book.pages.delete.titleBare', { page: number ?? '' });
}

function sentence(parts: string[], language: string): string {
  return new Intl.ListFormat(language, { style: 'long', type: 'conjunction' }).format(parts);
}

function DeleteList({ summary, day }: { summary: DeleteSummary; day: boolean }) {
  const { t, i18n } = useTranslation();
  const removedCount = summary.removed.reduce((sum, entry) => sum + entry.count, 0);
  const stayCount = summary.photos + summary.stops;
  if (removedCount === 0 && stayCount === 0 && !day) return null;

  const removed = sentence(summary.removed.map(({ type, count }) => t(`book.pages.delete.kinds.${type}`, { count })), i18n.language);
  const stays = sentence(
    [
      ...(summary.photos > 0 ? [t('book.pages.delete.kinds.photos', { count: summary.photos })] : []),
      ...(summary.stops > 0 ? [t('book.pages.delete.kinds.stops', { count: summary.stops })] : []),
    ],
    i18n.language
  );
  return (
    <ul data-testid="page-delete-list" className="m-0 mt-3.5 grid list-none gap-[7px] rounded-[10px] bg-[var(--book-paper-warm)] p-[12px_14px] text-[13px] text-[var(--book-ink)]">
      {removedCount > 0 && (
        <li data-testid="page-delete-removes" className="flex items-center gap-[9px]">
          <StickyNote aria-hidden="true" width={16} height={16} className="shrink-0 text-[var(--book-ink-3)]" />
          {t('book.pages.delete.removes', { count: removedCount, items: removed })}
        </li>
      )}
      {stayCount > 0 && (
        <li data-testid="page-delete-stays" className="flex items-center gap-[9px] text-[var(--book-green-ink)]">
          <Check aria-hidden="true" width={16} height={16} className="shrink-0" />
          {t('book.pages.delete.stays', { count: stayCount, items: stays })}
        </li>
      )}
      {day && (
        <li data-testid="page-delete-restorable" className="flex items-center gap-[9px] text-[var(--book-green-ink)]">
          <Undo2 aria-hidden="true" width={16} height={16} className="shrink-0" />
          {t('book.pages.delete.restorable')}
        </li>
      )}
    </ul>
  );
}

export function DeletePageDialog({ target, onConfirm, onClose }: DialogProps) {
  const { t } = useTranslation();
  const day = target?.page.kind === 'day';
  return (
    <DialogRoot open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent role="alertdialog" size="sm" className="p-[22px]" style={{ background: 'var(--book-pop)', color: 'var(--book-ink)' }}>
        <span aria-hidden="true" className="grid size-10 place-items-center rounded-[10px] bg-[var(--book-danger-soft)] text-[var(--book-danger-ink)]">
          <TriangleAlert width={22} height={22} />
        </span>
        <DialogTitle className="mb-2 mt-3.5 whitespace-normal break-words text-[23px] font-medium leading-[1.15] tracking-[-0.015em]" style={{ fontFamily: 'var(--font-serif)' }}>
          {target ? deleteTitle(target, t) : ''}
        </DialogTitle>
        <DialogDescription className="m-0 text-sm leading-normal text-[var(--book-ink-2)]">
          {day ? t('book.pages.delete.bodyDay') : t('book.pages.delete.bodyCustom')}
        </DialogDescription>
        {target && <DeleteList summary={deleteSummary(target.page, target.trip)} day={day} />}
        <DialogFooter className="mt-5 border-0 bg-transparent p-0 sm:p-0">
          <Button variant="ghost" data-testid="page-delete-cancel" onClick={onClose}>
            {t('book.pages.delete.keep')}
          </Button>
          <Button variant="danger" data-testid="page-delete-confirm" onClick={() => target && onConfirm(target.page.id)}>
            <Trash2 aria-hidden="true" width={16} height={16} />
            {t('book.pages.delete.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </DialogRoot>
  );
}
