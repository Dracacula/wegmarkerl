import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { getCountryName } from '@/components/atlas/atlasMath';
import type { JournalTripDto } from '@/lib/types';
import { TRAY, TRAY_GROUPS, type TrayGroupId } from '../config/tray';
import { STICKER_IDS, type JournalDocumentV2, type JournalElementType, type JournalPageDocV2, type StickerId } from '../domain/chapterTypes';
import { findDay } from '../domain/dayScope';
import { suggestedLayoutIds, trayItemStatus, trayOptionValue, type TrayAddOptions, type TrayItemStatus } from '../domain/trayItems';
import { STICKER_CATALOG, StickerGraphic } from '../render/elements/StickerPack';
import { LayoutPicker } from './LayoutPicker';
import { TRAY_GROUP_ICONS, TRAY_TYPE_ICONS } from './trayIcons';

export type TrayVariant = 'desk' | 'sheet';

export interface TrayProps {
  page: JournalPageDocV2;
  chapter: JournalDocumentV2;
  trip: JournalTripDto;
  variant: TrayVariant;
  onAdd(type: JournalElementType, opts?: TrayAddOptions): void;
  onApplyLayout(layoutId: string): void;
}

const FOCUS = 'outline-offset-1 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]';
const STICKER_SET = new Set<string>(STICKER_IDS);

interface TileProps {
  type: JournalElementType;
  opts?: TrayAddOptions;
  label: string;
  status: TrayItemStatus;
  icon: ReactNode;
  onAdd(type: JournalElementType, opts?: TrayAddOptions): void;
}

/** A tray item: tap adds it, a drag carries it. A disabled one stays in the tray with its reason as the tooltip and cannot be picked up. */
function Tile({ type, opts, label, status, icon, onAdd }: TileProps) {
  const { t } = useTranslation();
  const reason = status.reason ? t(status.reason.key, status.reason.values) : undefined;
  const value = trayOptionValue(type, opts);
  return (
    <button
      type="button"
      data-testid={`tray-item-${type}${value ? `-${value}` : ''}`}
      aria-disabled={status.disabled || undefined}
      title={reason ?? label}
      aria-description={reason}
      {...(status.disabled ? {} : { 'data-tray-item': type, 'data-tray-value': value, 'data-tray-label': label })}
      onClick={() => !status.disabled && onAdd(type, opts)}
      className={`flex flex-none select-none flex-col items-center justify-center gap-1.5 rounded-[10px] border-0 px-1 text-[11.5px] font-semibold ${FOCUS}`}
      style={{
        width: TRAY.tile.w,
        height: TRAY.tile.h,
        fontFamily: 'var(--font-sans)',
        background: 'var(--book-paper)',
        color: 'var(--book-ink-2)',
        boxShadow: '0 0 0 1px var(--book-rule-strong), 0 2px 3px -1px rgb(40 30 10/.2)',
        opacity: status.disabled ? 0.5 : 1,
        cursor: status.disabled ? 'not-allowed' : 'grab',
        touchAction: 'pan-x',
      }}
    >
      <span className="grid place-items-center text-[var(--book-brass-ink)]" style={{ height: TRAY.sticker.previewPx }}>
        {icon}
      </span>
      <span className="max-w-full truncate">{label}</span>
    </button>
  );
}

function TypeIcon({ type }: { type: JournalElementType }) {
  const Icon = TRAY_TYPE_ICONS[type];
  return <Icon aria-hidden="true" width={22} height={22} strokeWidth={1.6} />;
}

export function Tray({ page, chapter, trip, variant, onAdd, onApplyLayout }: TrayProps) {
  const { t, i18n } = useTranslation();
  const [tab, setTab] = useState<TrayGroupId>('layouts');
  const [collapsed, setCollapsed] = useState(false);
  const layoutless = chapter.fillMode === 'manual' && page.kind === 'day' && !page.layoutId;
  const lastPage = useRef(page.id);
  useEffect(() => {
    if (lastPage.current === page.id) return;
    lastPage.current = page.id;
    if (layoutless) setTab('layouts');
  }, [page.id, layoutless]);

  const ctx = { doc: chapter, page, trip };
  const day = findDay(trip, page.dayId, page.dayNumber);
  const dayNumber = page.dayNumber ?? day?.dayNumber;
  const layoutsTitle = page.kind === 'day' && dayNumber != null ? t('book.tray.layoutsForDay', { number: dayNumber }) : t('book.tray.layoutsForPage');
  const suggested = chapter.fillMode === 'assist' && page.kind === 'day' ? suggestedLayoutIds({ page, trip }) : [];
  const metrics = TRAY[variant];
  const sheet = variant === 'sheet';

  const tile = (type: JournalElementType, opts?: TrayAddOptions, label = t(`book.design.type.${type}`), icon: ReactNode = <TypeIcon type={type} />) => (
    <Tile key={`${type}:${trayOptionValue(type, opts) ?? ''}`} type={type} opts={opts} label={label} icon={icon} status={trayItemStatus(type, opts, ctx)} onAdd={onAdd} />
  );

  const itemsOf = (type: JournalElementType): ReactNode => {
    if (type === 'stamp') {
      if (trip.countries.length === 0) return tile('stamp');
      return trip.countries.map((country) => tile('stamp', { countryCode: country.code.toUpperCase() }, getCountryName(country.code, i18n.language) || country.code));
    }
    if (type === 'sticker') {
      return STICKER_CATALOG.filter((s) => STICKER_SET.has(s.id)).map((s) =>
        tile('sticker', { stickerId: s.id as StickerId }, t(s.labelKey), <StickerGraphic stickerId={s.id} style={{ width: TRAY.sticker.previewPx, height: TRAY.sticker.previewPx }} />)
      );
    }
    return tile(type);
  };

  const groupLabel = (id: TrayGroupId) => t(`book.tray.${id}`);
  const group = TRAY_GROUPS.find((g) => g.id === tab)!;

  return (
    <div
      role="region"
      aria-label={t('book.tray.label')}
      data-testid="tray"
      data-variant={variant}
      data-tray-trip={trip.tripId}
      className="relative"
      style={{
        background: 'var(--book-grain), var(--book-tray)',
        color: 'var(--book-ink)',
        boxShadow: sheet ? '0 0 0 1px var(--book-desk-line), 0 -12px 28px -12px rgb(40 30 10/.4)' : '0 -1px 0 var(--book-desk-line), 0 -10px 24px -14px rgb(40 30 10/.3)',
        borderRadius: sheet ? `${TRAY.sheet.radius}px ${TRAY.sheet.radius}px 0 0` : undefined,
        paddingBottom: sheet ? 'var(--safe-bottom)' : undefined,
      }}
    >
      {!sheet && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0"
          style={{ top: -TRAY.desk.lipPx, height: TRAY.desk.lipPx, background: 'var(--book-weave), var(--book-linen)', boxShadow: '0 -1px 0 var(--book-linen-edge)' }}
        />
      )}
      {sheet && (
        <button
          type="button"
          data-testid="tray-handle"
          aria-label={t('book.tray.toggle')}
          aria-expanded={!collapsed}
          onClick={() => setCollapsed((c) => !c)}
          className={`mx-auto flex h-5 w-24 items-center justify-center border-0 bg-transparent p-0 ${FOCUS}`}
        >
          <i className="block rounded-[3px]" style={{ width: TRAY.sheet.handle.w, height: TRAY.sheet.handle.h, background: 'var(--book-pencil)' }} />
        </button>
      )}
      <div
        role="tablist"
        aria-label={t('book.tray.tabs')}
        className="flex items-center overflow-x-auto border-b border-[var(--book-rule)] [scrollbar-width:none]"
        style={{ height: metrics.tabsH, padding: sheet ? '0 10px' : '0 20px', gap: sheet ? 0 : 4 }}
      >
        {TRAY_GROUPS.map(({ id }) => {
          const Icon = TRAY_GROUP_ICONS[id];
          const on = id === tab;
          const title = id === 'layouts' ? layoutsTitle : groupLabel(id);
          return (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tray-tab-${id}`}
              aria-selected={on}
              aria-controls="tray-panel"
              aria-label={title}
              title={title}
              data-testid={`tray-tab-${id}`}
              onClick={() => {
                setTab(id);
                setCollapsed(false);
              }}
              className={`inline-flex flex-none items-center gap-[7px] rounded-lg border-0 text-[13px] font-semibold whitespace-nowrap ${FOCUS}`}
              style={{
                height: sheet ? 32 : 30,
                padding: `0 ${metrics.tabPadX}px`,
                fontFamily: 'var(--font-sans)',
                color: on ? 'var(--book-ink)' : 'var(--book-ink-3)',
                background: on ? 'var(--book-brass-soft)' : 'transparent',
                boxShadow: on ? 'inset 0 -2px 0 var(--book-brass)' : undefined,
              }}
            >
              <Icon aria-hidden="true" width={15} height={15} className="max-[420px]:hidden" />
              {groupLabel(id)}
            </button>
          );
        })}
      </div>
      {!collapsed && (
        <div
          role="tabpanel"
          id="tray-panel"
          aria-labelledby={`tray-tab-${tab}`}
          data-testid="tray-panel"
          className="flex overflow-x-auto overflow-y-hidden [scrollbar-width:thin]"
          style={{ padding: metrics.rowPad, gap: metrics.rowGap }}
        >
          {tab === 'layouts' ? (
            <LayoutPicker currentLayoutId={page.layoutId} suggested={suggested} onApply={onApplyLayout} />
          ) : (
            group.items?.map((type) => itemsOf(type))
          )}
        </div>
      )}
    </div>
  );
}
