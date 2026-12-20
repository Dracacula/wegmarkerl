import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { getCountryName } from '@/components/atlas/atlasMath';
import type { JournalTripDto } from '@/lib/types';
import { useWheelScrollX } from '@/lib/useWheelScrollX';
import { ELEMENT_TINTS } from '../config/elementTint';
import { optionGroups } from '../config/itemOptions';
import { TOUCH_HIT_Y } from '../config/shell';
import { BOOK_TRAY_GROUPS, TRAY, TRAY_GROUPS, type TrayGroupId } from '../config/tray';
import { isBookScope } from '../domain/bookScope';
import { STICKER_IDS, type JournalDocumentV2, type JournalElement, type JournalElementType, type JournalPageDocV2, type StickerId } from '../domain/chapterTypes';
import { findDay } from '../domain/dayScope';
import { suggestedLayoutIds, trayItemStatus, trayOptionValue, type TrayAddOptions, type TrayItemStatus } from '../domain/trayItems';
import { STICKER_CATALOG, StickerGraphic } from '../render/elements/StickerPack';
import { ElementOptions } from './ElementOptions';
import { LayoutPicker } from './LayoutPicker';
import { TRAY_GROUP_ICONS, TRAY_TYPE_ICONS } from './trayIcons';

export type TrayVariant = 'desk' | 'sheet' | 'side';

export interface TrayProps {
  page: JournalPageDocV2;
  chapter: JournalDocumentV2;
  trip: JournalTripDto;
  variant: TrayVariant;
  /** No page is on screen to add to (a cover or contents leaf): the tray keeps its place and its height, and every item is off. */
  idle?: boolean;
  /** Counts up whenever the Layouts tab is asked for. */
  layoutsRequest?: number;
  /** The selected element: with style options it gets its own first tab. */
  element?: JournalElement;
  /** Counts up whenever an element is picked on the page, which opens its tab. Adding from the tray does not. */
  elementRequest?: number;
  onOption?(field: string, id: string): void;
  onAdd(type: JournalElementType, opts?: TrayAddOptions): void;
  onApplyLayout(layoutId: string): void;
}

const ELEMENT_TAB = 'element';
type TabId = TrayGroupId | typeof ELEMENT_TAB;

const FOCUS = 'outline-offset-1 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]';
const STICKER_SET = new Set<string>(STICKER_IDS);

interface TileProps {
  type: JournalElementType;
  opts?: TrayAddOptions;
  label: string;
  status: TrayItemStatus;
  icon: ReactNode;
  /** The side sheet scrolls down, so a tile must leave vertical pans to it. */
  touchAction: 'pan-x' | 'pan-y';
  onAdd(type: JournalElementType, opts?: TrayAddOptions): void;
}

/** A tray item: tap adds it, a drag carries it. A disabled one stays in the tray with its reason as the tooltip and cannot be picked up. */
function Tile({ type, opts, label, status, icon, touchAction, onAdd }: TileProps) {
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
      className={`flex flex-none select-none flex-col items-center justify-center gap-1 rounded-[10px] border-0 px-0.5 text-[11.5px] font-semibold leading-[1.15] ${FOCUS}`}
      style={{
        width: TRAY.tile.w,
        height: TRAY.tile.h,
        fontFamily: 'var(--font-sans)',
        background: 'var(--book-paper)',
        color: 'var(--book-ink-2)',
        boxShadow: '0 0 0 1px var(--book-rule-strong), 0 2px 3px -1px rgb(40 30 10/.2)',
        opacity: status.disabled ? 0.5 : 1,
        cursor: status.disabled ? 'not-allowed' : 'grab',
        touchAction,
      }}
    >
      <span className="grid place-items-center text-[var(--book-brass-ink)]" style={{ height: TRAY.sticker.previewPx }}>
        {icon}
      </span>
      <span className="line-clamp-2 max-w-full break-words text-center [overflow-wrap:anywhere]">{label}</span>
    </button>
  );
}

function TypeIcon({ type }: { type: JournalElementType }) {
  const Icon = TRAY_TYPE_ICONS[type];
  return <Icon aria-hidden="true" width={22} height={22} strokeWidth={1.6} />;
}

export function Tray({ page, chapter, trip, variant, idle = false, layoutsRequest = 0, element, elementRequest = 0, onOption, onAdd, onApplyLayout }: TrayProps) {
  const tabsWheelRef = useWheelScrollX();
  const panelWheelRef = useWheelScrollX();
  const { t, i18n } = useTranslation();
  const groups = isBookScope(trip.tripId) ? BOOK_TRAY_GROUPS : TRAY_GROUPS;
  const [pickedTab, setTab] = useState<TrayGroupId>('layouts');
  const tab = groups.some((g) => g.id === pickedTab) ? pickedTab : groups[0].id;
  const [expanded, setExpanded] = useState(false);
  const tabRefs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});
  const elementGroups = element ? optionGroups(element) : [];
  const elementTab = element && elementGroups.length > 0 && onOption ? { element, groups: elementGroups, tint: ELEMENT_TINTS[element.type] } : null;
  const [elementFor, setElementFor] = useState<string | null>(null);
  const [seenRequest, setSeenRequest] = useState(elementRequest);
  if (seenRequest !== elementRequest) {
    setSeenRequest(elementRequest);
    setElementFor(elementTab?.element.id ?? null);
  }
  const onElement = !!elementTab && elementFor === elementTab.element.id;
  const dragStart = useRef<number | null>(null);
  const dragged = useRef(false);
  useEffect(() => {
    if (layoutsRequest === 0) return;
    setTab('layouts');
    setElementFor(null);
    setExpanded(true);
  }, [layoutsRequest]);
  const layoutless = chapter.fillMode === 'manual' && page.kind === 'day' && !page.layoutId;
  const lastPage = useRef(page.id);
  useEffect(() => {
    if (lastPage.current === page.id) return;
    lastPage.current = page.id;
    if (layoutless) {
      setTab('layouts');
      setElementFor(null);
    }
  }, [page.id, layoutless]);

  const ctx = { doc: chapter, page, trip };
  const day = findDay(trip, page.dayId, page.dayNumber);
  const dayNumber = page.dayNumber ?? day?.dayNumber;
  const layoutsTitle = page.kind === 'day' && dayNumber != null ? t('book.tray.layoutsForDay', { number: dayNumber }) : t('book.tray.layoutsForPage');
  const suggested = chapter.fillMode === 'assist' && page.kind === 'day' ? suggestedLayoutIds({ page, trip }) : [];
  const metrics = TRAY[variant];
  const sheet = variant === 'sheet';
  const side = variant === 'side';

  const tile = (type: JournalElementType, opts?: TrayAddOptions, label = t(`book.design.type.${type}`), icon: ReactNode = <TypeIcon type={type} />) => (
    <Tile key={`${type}:${trayOptionValue(type, opts) ?? ''}`} type={type} opts={opts} label={label} icon={icon} status={idle ? { disabled: true } : trayItemStatus(type, opts, ctx)} touchAction={side ? 'pan-y' : 'pan-x'} onAdd={onAdd} />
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
  const group = groups.find((g) => g.id === tab)!;

  const tabOrder: TabId[] = [...(elementTab ? [ELEMENT_TAB as TabId] : []), ...groups.map((g) => g.id)];
  const activeTab: TabId = onElement ? ELEMENT_TAB : tab;
  const selectTab = (id: TabId, focus = false) => {
    if (id === ELEMENT_TAB) setElementFor(elementTab?.element.id ?? null);
    else {
      setTab(id);
      setElementFor(null);
    }
    if (focus) tabRefs.current[id]?.focus();
  };
  const onTabKey = (event: KeyboardEvent) => {
    const at = tabOrder.indexOf(activeTab);
    const last = tabOrder.length - 1;
    const next = { ArrowRight: at === last ? 0 : at + 1, ArrowLeft: at === 0 ? last : at - 1, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    selectTab(tabOrder[next], true);
  };
  const touch = sheet || side;
  const tabHeight = touch ? 32 : 30;
  const tabClass = `inline-flex flex-none items-center gap-[7px] rounded-lg border-0 text-[13px] font-semibold whitespace-nowrap ${touch ? TOUCH_HIT_Y : ''} ${FOCUS}`;
  const ruleColor = onElement ? elementTab.tint.accent : undefined;

  const onHandleDown = (event: PointerEvent) => {
    dragStart.current = event.clientY;
    dragged.current = false;
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const onHandleUp = (event: PointerEvent) => {
    const start = dragStart.current;
    dragStart.current = null;
    if (start === null) return;
    const dy = event.clientY - start;
    if (Math.abs(dy) < TRAY.sheet.handle.dragPx) return;
    dragged.current = true;
    setExpanded(dy < 0);
  };

  return (
    <div
      role="region"
      aria-label={t('book.tray.label')}
      data-testid="tray"
      data-variant={variant}
      data-tray-trip={trip.tripId}
      className={side ? 'relative flex h-full min-h-0 flex-col' : 'relative'}
      style={{
        background: 'var(--book-grain), var(--book-tray)',
        color: 'var(--book-ink)',
        borderLeft: side ? `3px solid ${ruleColor ?? 'var(--book-linen)'}` : undefined,
        boxShadow: side ? '-10px 0 24px -14px rgb(40 30 10/.4)' : sheet ? '0 0 0 1px var(--book-desk-line), 0 -12px 28px -12px rgb(40 30 10/.4)' : '0 -1px 0 var(--book-desk-line), 0 -10px 24px -14px rgb(40 30 10/.3)',
        borderRadius: sheet ? `${TRAY.sheet.radius}px ${TRAY.sheet.radius}px 0 0` : undefined,
        paddingBottom: sheet ? 'var(--safe-bottom)' : undefined,
      }}
    >
      {ruleColor && !side && (
        <span
          aria-hidden="true"
          data-testid="tray-rule"
          className="pointer-events-none absolute inset-x-0 top-0 h-[3px]"
          style={{ background: ruleColor, borderRadius: sheet ? `${TRAY.sheet.radius}px ${TRAY.sheet.radius}px 0 0` : undefined }}
        />
      )}
      {variant === 'desk' && (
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
          aria-expanded={expanded}
          onPointerDown={onHandleDown}
          onPointerUp={onHandleUp}
          onPointerCancel={() => (dragStart.current = null)}
          onClick={() => {
            if (dragged.current) dragged.current = false;
            else setExpanded((e) => !e);
          }}
          className={`mx-auto flex h-5 w-24 items-center justify-center border-0 bg-transparent p-0 ${FOCUS}`}
          style={{ touchAction: 'none' }}
        >
          <i className="block rounded-[3px]" style={{ width: TRAY.sheet.handle.w, height: TRAY.sheet.handle.h, background: 'var(--book-pencil)' }} />
        </button>
      )}
      <div
        ref={tabsWheelRef}
        role="tablist"
        aria-label={t('book.tray.tabs')}
        onKeyDown={onTabKey}
        className="flex flex-none items-center overflow-x-auto border-b border-[var(--book-rule)] [scrollbar-width:none]"
        style={{ height: metrics.tabsH, padding: sheet || side ? '0 10px' : '0 20px', gap: sheet || side ? 0 : 4 }}
      >
        {elementTab && (
          <>
            <button
              type="button"
              role="tab"
              id="tray-tab-element"
              aria-selected={onElement}
              tabIndex={onElement ? 0 : -1}
              ref={(node) => {
                tabRefs.current[ELEMENT_TAB] = node;
              }}
              aria-controls="tray-panel"
              aria-label={t(`book.tray.elementTab.${elementTab.element.type}`)}
              data-testid="tray-tab-element"
              onClick={() => selectTab(ELEMENT_TAB)}
              className={tabClass}
              style={{
                height: tabHeight,
                padding: `0 ${metrics.tabPadX}px`,
                fontFamily: 'var(--font-sans)',
                color: onElement ? elementTab.tint.ink : 'var(--book-ink-3)',
                background: onElement ? elementTab.tint.soft : 'transparent',
                boxShadow: onElement ? `inset 0 -2px 0 ${elementTab.tint.accent}` : undefined,
              }}
            >
              <i aria-hidden="true" className="block size-[9px] flex-none rounded-full" style={{ background: elementTab.tint.accent }} />
              {t(`book.tray.elementTab.${elementTab.element.type}`)}
            </button>
            <span aria-hidden="true" className="mx-1 h-[18px] w-px flex-none" style={{ background: 'var(--book-rule-strong)' }} />
          </>
        )}
        {groups.map(({ id }) => {
          const Icon = TRAY_GROUP_ICONS[id];
          const on = id === activeTab;
          const title = id === 'layouts' ? layoutsTitle : groupLabel(id);
          return (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tray-tab-${id}`}
              aria-selected={on}
              tabIndex={on ? 0 : -1}
              ref={(node) => {
                tabRefs.current[id] = node;
              }}
              aria-controls="tray-panel"
              aria-label={title}
              title={title}
              data-testid={`tray-tab-${id}`}
              onClick={() => selectTab(id)}
              className={tabClass}
              style={{
                height: tabHeight,
                padding: `0 ${metrics.tabPadX}px`,
                fontFamily: 'var(--font-sans)',
                color: on ? 'var(--book-ink)' : 'var(--book-ink-3)',
                background: on ? 'var(--book-brass-soft)' : 'transparent',
                boxShadow: on ? 'inset 0 -2px 0 var(--book-brass)' : undefined,
              }}
            >
              <Icon aria-hidden="true" width={15} height={15} />
              {groupLabel(id)}
            </button>
          );
        })}
      </div>
      <div
        key={activeTab}
        ref={panelWheelRef}
        role="tabpanel"
        id="tray-panel"
        aria-labelledby={`tray-tab-${activeTab}`}
        data-testid="tray-panel"
        data-expanded={sheet ? expanded : undefined}
        className={`flex [scrollbar-width:thin] ${side ? 'min-h-0 flex-1 flex-wrap content-start overflow-y-auto overflow-x-hidden' : sheet && expanded ? 'flex-wrap content-start overflow-y-auto overflow-x-hidden' : 'overflow-x-auto overflow-y-hidden'}`}
        style={{ padding: metrics.rowPad, gap: metrics.rowGap, maxHeight: sheet && expanded ? TRAY.sheet.fullMaxHeight : undefined, minHeight: side ? undefined : sheet ? TRAY.panelMinPx.sheet : TRAY.panelMinPx.desk }}
      >
        {onElement ? (
          <ElementOptions element={elementTab.element} groups={elementTab.groups} tint={elementTab.tint} onOption={onOption!} touch={touch} wrap={side || (sheet && expanded)} />
        ) : tab === 'layouts' ? (
          <LayoutPicker currentLayoutId={page.layoutId} suggested={suggested} disabled={idle} onApply={onApplyLayout} />
        ) : (
          group.items?.map((type) => itemsOf(type))
        )}
      </div>
    </div>
  );
}
