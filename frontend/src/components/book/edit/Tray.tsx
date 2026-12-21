import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { getCountryName } from '@/components/atlas/atlasMath';
import type { JournalTripDto } from '@/lib/types';
import { ELEMENT_TINTS } from '../config/elementTint';
import { optionGroups } from '../config/itemOptions';
import { BOOK_TRAY_GROUPS, TRAY, TRAY_GROUPS, type TrayGroupId } from '../config/tray';
import { isBookScope } from '../domain/bookScope';
import { STICKER_IDS, type JournalDocumentV2, type JournalElement, type JournalElementType, type JournalPageDocV2, type StickerId } from '../domain/chapterTypes';
import { findDay } from '../domain/dayScope';
import { suggestedLayoutIds, trayItemStatus, trayOptionValue, type TrayAddOptions, type TrayItemStatus } from '../domain/trayItems';
import { STICKER_CATALOG, StickerGraphic } from '../render/elements/StickerPack';
import { ElementOptions } from './ElementOptions';
import { LayoutPicker } from './LayoutPicker';
import { TrayFrame, type TrayPanelContext, type TrayTab, type TrayVariant } from './TrayFrame';
import { TRAY_GROUP_ICONS, TRAY_TYPE_ICONS } from './trayIcons';

/** A tab for what a page on screen is (the contents page's or the bookplate's look). The one of the page the tray works on opens first. */
export interface TrayPageTab {
  id: string;
  /** The book page it belongs to. */
  pageId: string;
  /** Opened only by the user: page changes and a changing tab list never switch to it. */
  passive?: boolean;
  label: string;
  icon: ReactNode;
  render(context: TrayPanelContext): ReactNode;
}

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
  pageTabs?: readonly TrayPageTab[];
  onAdd(type: JournalElementType, opts?: TrayAddOptions): void;
  onApplyLayout(layoutId: string): void;
}

const ELEMENT_TAB = 'element';
const NO_PAGE_TABS: readonly TrayPageTab[] = [];
type TabId = TrayGroupId | typeof ELEMENT_TAB | string;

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

export function Tray({ page, chapter, trip, variant, idle = false, layoutsRequest = 0, element, elementRequest = 0, onOption, pageTabs = NO_PAGE_TABS, onAdd, onApplyLayout }: TrayProps) {
  const { t, i18n } = useTranslation();
  const groups = isBookScope(trip.tripId) ? BOOK_TRAY_GROUPS : TRAY_GROUPS;
  const [pickedTab, setTab] = useState<TrayGroupId>('layouts');
  const tab = groups.some((g) => g.id === pickedTab) ? pickedTab : groups[0].id;
  const elementGroups = element ? optionGroups(element, { trip }) : [];
  const elementTab = element && elementGroups.length > 0 && onOption ? { element, groups: elementGroups, tint: ELEMENT_TINTS[element.type] } : null;
  const [elementFor, setElementFor] = useState<string | null>(null);
  const [seenRequest, setSeenRequest] = useState(elementRequest);
  if (seenRequest !== elementRequest) {
    setSeenRequest(elementRequest);
    setElementFor(elementTab?.element.id ?? null);
  }
  const onElement = !!elementTab && elementFor === elementTab.element.id;
  const eagerTabs = pageTabs.filter((p) => !p.passive);
  const preferredPageTab = (eagerTabs.find((p) => p.pageId === page.id) ?? eagerTabs[eagerTabs.length - 1])?.id ?? null;
  const [openPageTab, setOpenPageTab] = useState<string | null>(preferredPageTab);
  const pageTabKey = pageTabs.map((p) => p.id).join('|');
  const [seenPageTabs, setSeenPageTabs] = useState(pageTabKey);
  if (seenPageTabs !== pageTabKey) {
    setSeenPageTabs(pageTabKey);
    setOpenPageTab(preferredPageTab);
  }
  const [seenPage, setSeenPage] = useState(page.id);
  if (seenPage !== page.id) {
    setSeenPage(page.id);
    const own = eagerTabs.find((p) => p.pageId === page.id);
    if (own) setOpenPageTab(own.id);
  }
  const pageTab = onElement ? undefined : pageTabs.find((p) => p.id === openPageTab);
  useEffect(() => {
    if (layoutsRequest === 0) return;
    setTab('layouts');
    setElementFor(null);
    setOpenPageTab(null);
  }, [layoutsRequest]);
  const layoutless = chapter.fillMode === 'manual' && page.kind === 'day' && !page.layoutId;
  const lastPage = useRef(page.id);
  useEffect(() => {
    if (lastPage.current === page.id) return;
    lastPage.current = page.id;
    if (layoutless) {
      setTab('layouts');
      setElementFor(null);
      setOpenPageTab(null);
    }
  }, [page.id, layoutless]);

  const ctx = { doc: chapter, page, trip };
  const day = findDay(trip, page.dayId, page.dayNumber);
  const dayNumber = page.dayNumber ?? day?.dayNumber;
  const layoutsTitle = page.kind === 'day' && dayNumber != null ? t('book.tray.layoutsForDay', { number: dayNumber }) : t('book.tray.layoutsForPage');
  const suggested = chapter.fillMode === 'assist' && page.kind === 'day' ? suggestedLayoutIds({ page, trip }) : [];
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

  const activeTab: TabId = onElement ? ELEMENT_TAB : pageTab ? pageTab.id : tab;
  const selectTab = (id: string) => {
    if (id === ELEMENT_TAB) {
      setElementFor(elementTab?.element.id ?? null);
    } else if (pageTabs.some((p) => p.id === id)) {
      setElementFor(null);
      setOpenPageTab(id);
    } else {
      setOpenPageTab(null);
      setTab(id as TrayGroupId);
      setElementFor(null);
    }
  };
  const ElementIcon = elementTab ? TRAY_TYPE_ICONS[elementTab.element.type] : null;
  const tabs: TrayTab[] = [
    ...(elementTab ? [{ id: ELEMENT_TAB, label: t(`book.tray.elementTab.${elementTab.element.type}`), icon: ElementIcon && <ElementIcon aria-hidden="true" width={15} height={15} /> }] : []),
    ...eagerTabs.map((p) => ({ id: p.id, label: p.label, icon: p.icon })),
    ...groups.map(({ id }) => {
      const Icon = TRAY_GROUP_ICONS[id];
      return { id, label: groupLabel(id), description: id === 'layouts' ? layoutsTitle : groupLabel(id), icon: <Icon aria-hidden="true" width={15} height={15} /> };
    }),
    ...pageTabs.filter((p) => p.passive).map((p) => ({ id: p.id, label: p.label, icon: p.icon })),
  ];

  return (
    <TrayFrame
      variant={variant}
      tabs={tabs}
      active={activeTab}
      onSelect={selectTab}
      label={t('book.tray.label')}
      expandRequest={layoutsRequest}
      rootAttrs={{ 'data-tray-trip': trip.tripId }}
    >
      {({ touch, wrap }) =>
        pageTab ? (
          pageTab.render({ touch, wrap })
        ) : onElement ? (
          <ElementOptions element={elementTab.element} groups={elementTab.groups} tint={elementTab.tint} onOption={onOption!} touch={touch} wrap={wrap} />
        ) : tab === 'layouts' ? (
          <LayoutPicker currentLayoutId={page.layoutId} suggested={suggested} disabled={idle} onApply={onApplyLayout} />
        ) : (
          group.items?.map((type) => itemsOf(type))
        )
      }
    </TrayFrame>
  );
}
