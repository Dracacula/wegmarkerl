import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import type { LucideIcon } from 'lucide-react';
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
import { TrayTile } from './TrayTile';
import { TrayFrame, type TrayPanelContext, type TrayTab, type TrayVariant } from './TrayFrame';
import { TRAY_GROUP_ICONS, TRAY_TYPE_ICONS } from './trayIcons';
import { ELEMENT_TAB, useTrayTabs } from './useTrayTabs';

export interface TrayPageTab {
  id: string;
  pageId: string;
  passive?: boolean;
  lead?: { request: number };
  label: string;
  icon: ReactNode;
  render(context: TrayPanelContext): ReactNode;
}

export interface TrayProps {
  page: JournalPageDocV2;
  chapter: JournalDocumentV2;
  trip: JournalTripDto;
  variant: TrayVariant;
  idle?: boolean;
  layoutsRequest?: number;
  element?: JournalElement;
  elementRequest?: number;
  onOption?(field: string, id: string): void;
  onFit?(): void;
  pageTabs?: readonly TrayPageTab[];
  onAdd(type: JournalElementType, opts?: TrayAddOptions): void;
  onApplyLayout(layoutId: string): void;
}

const NO_PAGE_TABS: readonly TrayPageTab[] = [];

const STICKER_SET = new Set<string>(STICKER_IDS);

interface TileProps {
  type: JournalElementType;
  opts?: TrayAddOptions;
  label: string;
  status: TrayItemStatus;
  icon: ReactNode;
  touchAction: 'pan-x' | 'pan-y';
  onAdd(type: JournalElementType, opts?: TrayAddOptions): void;
}

function Tile({ type, opts, label, status, icon, touchAction, onAdd }: TileProps) {
  const { t } = useTranslation();
  const reason = status.reason ? t(status.reason.key, status.reason.values) : undefined;
  const value = trayOptionValue(type, opts);
  return (
    <TrayTile
      testId={`tray-item-${type}${value ? `-${value}` : ''}`}
      label={label}
      icon={icon}
      disabled={status.disabled}
      reason={reason}
      touchAction={touchAction}
      drag={{ 'data-tray-item': type, 'data-tray-value': value, 'data-tray-label': label }}
      onPick={() => onAdd(type, opts)}
    />
  );
}

function TypeIcon({ type }: { type: JournalElementType }) {
  const Icon = TRAY_TYPE_ICONS[type];
  return <Icon aria-hidden="true" width={TRAY.tile.iconPx} height={TRAY.tile.iconPx} strokeWidth={1.5} />;
}

const FITTABLE: ReadonlySet<JournalElementType> = new Set(['photo', 'gallery']);

interface TabSources {
  t: TFunction;
  groups: readonly { id: TrayGroupId }[];
  layoutsTitle: string;
  elementType: JournalElementType | undefined;
  leadTab: TrayPageTab | undefined;
  eagerTabs: readonly TrayPageTab[];
  pageTabs: readonly TrayPageTab[];
}

const tabIconOf = (Icon: LucideIcon) => <Icon aria-hidden="true" width={15} height={15} />;
const asTab = ({ id, label, icon }: TrayPageTab): TrayTab => ({ id, label, icon });

/** Order: the selected element, a marker or other leading tab, the page's own tabs, the groups, then passive tabs. */
function trayTabs({ t, groups, layoutsTitle, elementType, leadTab, eagerTabs, pageTabs }: TabSources): TrayTab[] {
  const groupTabs = groups.map(({ id }) => {
    const label = t(`book.tray.${id}`);
    return { id, label, description: id === 'layouts' ? layoutsTitle : label, icon: tabIconOf(TRAY_GROUP_ICONS[id]) };
  });
  return [
    ...(elementType ? [{ id: ELEMENT_TAB, label: t(`book.tray.elementTab.${elementType}`), icon: tabIconOf(TRAY_TYPE_ICONS[elementType]) }] : []),
    ...(leadTab ? [asTab(leadTab)] : []),
    ...eagerTabs.map(asTab),
    ...groupTabs,
    ...pageTabs.filter((p) => p.passive).map(asTab),
  ];
}

export function Tray({ page, chapter, trip, variant, idle = false, layoutsRequest = 0, element, elementRequest = 0, onOption, onFit, pageTabs = NO_PAGE_TABS, onAdd, onApplyLayout }: TrayProps) {
  const { t, i18n } = useTranslation();
  const groups = isBookScope(trip.tripId) ? BOOK_TRAY_GROUPS : TRAY_GROUPS;
  const elementGroups = element ? optionGroups(element, { trip }) : [];
  const elementTab = element && elementGroups.length > 0 && onOption ? { element, groups: elementGroups, tint: ELEMENT_TINTS[element.type] } : null;
  const { activeTab, tab, group, pageTab, onElement, leadTab, eagerTabs, selectTab } = useTrayTabs({ groups, page, chapter, elementTabId: elementTab?.element.id ?? null, elementRequest, layoutsRequest, pageTabs });
  const ctx = { doc: chapter, page, trip };
  const day = findDay(trip, page.dayId, page.dayNumber);
  const dayNumber = page.dayNumber ?? day?.dayNumber;
  const layoutsTitle = page.kind === 'day' && dayNumber != null ? t('book.tray.layoutsForDay', { number: dayNumber }) : t('book.tray.layoutsForPage');
  const suggested = chapter.fillMode === 'assist' && page.kind === 'day' ? suggestedLayoutIds({ page, trip }) : [];
  const side = variant === 'side';
  const touchAction = side ? 'pan-y' : 'pan-x';

  const tile = (type: JournalElementType, opts?: TrayAddOptions, label = t(`book.design.type.${type}`), icon: ReactNode = <TypeIcon type={type} />) => (
    <Tile key={`${type}:${trayOptionValue(type, opts) ?? ''}`} type={type} opts={opts} label={label} icon={icon} status={idle ? { disabled: true } : trayItemStatus(type, opts, ctx)} touchAction={touchAction} onAdd={onAdd} />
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

  const tabs = trayTabs({ t, groups, layoutsTitle, elementType: elementTab?.element.type, leadTab, eagerTabs, pageTabs });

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
        ) : onElement && elementTab ? (
          <ElementOptions element={elementTab.element} groups={elementTab.groups} tint={elementTab.tint} onOption={onOption!} onFit={FITTABLE.has(elementTab.element.type) ? onFit : undefined} touch={touch} wrap={wrap} />
        ) : tab === 'layouts' ? (
          <LayoutPicker currentLayoutId={page.layoutId} suggested={suggested} disabled={idle} touchAction={touchAction} onApply={onApplyLayout} />
        ) : (
          group.items?.map((type) => itemsOf(type))
        )
      }
    </TrayFrame>
  );
}
