import type { JournalTripDto } from '@/lib/types';
import {
  createClientId,
  MAX_PAGES,
  type JournalDocumentV1,
  type JournalElement,
  type JournalPageDoc,
} from './journalDocument';
import { getElementPlugin } from './elements/registry';
import { buildHydratedWeatherDefaults } from './KeepsakeWidgets';

const SAFE_X = 7;
const SAFE_W = 86;
const SAFE_TOP = 12;
const SAFE_BOTTOM = 91;
const GAP_X = 3;
const GAP_Y = 3;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function isAccentElement(el: JournalElement): boolean {
  const plugin = getElementPlugin(el.type);
  return plugin?.layoutProfile.kind === 'accent';
}

function isWideBlock(el: JournalElement): boolean {
  const plugin = getElementPlugin(el.type);
  if (!plugin) return false;
  if (plugin.layoutProfile.isWide) {
    return plugin.layoutProfile.isWide(el);
  }
  return plugin.layoutProfile.kind === 'wide';
}

function getIdealHeight(el: JournalElement, isPaired: boolean): number {
  const plugin = getElementPlugin(el.type);
  if (!plugin) return 22;
  if (el.type === 'note' && (el.variant === 'sticky' || el.variant === 'torn-paper')) {
    return plugin.layoutProfile.pairedHeight ?? 22;
  }
  if (isPaired && plugin.layoutProfile.pairedHeight != null) {
    return plugin.layoutProfile.pairedHeight;
  }
  return plugin.layoutProfile.idealHeight;
}

function getSemanticRank(el: JournalElement): number {
  const plugin = getElementPlugin(el.type);
  if (!plugin) return 99;
  if (el.type === 'note' && (el.variant === 'sticky' || el.variant === 'torn-paper')) {
    return plugin.layoutProfile.semanticRank - 1;
  }
  return plugin.layoutProfile.semanticRank;
}

interface LayoutRow {
  items: JournalElement[];
  idealH: number;
}

export function autoArrangePageElements(
  elements: readonly JournalElement[]
): JournalElement[] {
  if (elements.length === 0) return [];

  const locked = elements.filter((el) => el.locked);
  const unlocked = elements.filter((el) => !el.locked);
  if (unlocked.length === 0) return [...elements];

  const sorted = [...unlocked].sort((a, b) => {
    const rankDiff = getSemanticRank(a) - getSemanticRank(b);
    if (rankDiff !== 0) return rankDiff;
    return a.y - b.y || a.x - b.x;
  });

  const mainItems = sorted.filter((el) => !isAccentElement(el));
  const accents = sorted.filter((el) => isAccentElement(el));

  const rows: LayoutRow[] = [];
  let i = 0;
  while (i < mainItems.length) {
    const current = mainItems[i];
    if (isWideBlock(current)) {
      rows.push({
        items: [current],
        idealH: getIdealHeight(current, false),
      });
      i += 1;
      continue;
    }

    const next = i + 1 < mainItems.length ? mainItems[i + 1] : null;
    if (next && !isWideBlock(next)) {
      rows.push({
        items: [current, next],
        idealH: Math.max(getIdealHeight(current, true), getIdealHeight(next, true)),
      });
      i += 2;
    } else {
      rows.push({
        items: [current],
        idealH: getIdealHeight(current, false),
      });
      i += 1;
    }
  }

  const availableH = SAFE_BOTTOM - SAFE_TOP;
  const totalGaps = Math.max(0, rows.length - 1) * GAP_Y;
  const idealSum = rows.reduce((sum, r) => sum + r.idealH, 0);
  const scale =
    idealSum > 0 && idealSum + totalGaps > availableH
      ? Math.max(0.52, (availableH - totalGaps) / idealSum)
      : 1;

  const arranged = new Map<string, JournalElement>();
  let cursorY = SAFE_TOP;
  let zCursor = locked.reduce((max, el) => Math.max(max, el.zIndex), 0) + 1;
  let placedMapRect: { x: number; y: number; w: number; h: number } | null = null;

  for (const row of rows) {
    const rowH = round2(Math.max(9, row.idealH * scale));
    const clampedY = round2(Math.min(cursorY, Math.max(SAFE_TOP, SAFE_BOTTOM - rowH)));

    if (row.items.length === 1) {
      const item = row.items[0];
      const nextEl: JournalElement = {
        ...item,
        x: SAFE_X,
        y: clampedY,
        w: SAFE_W,
        h: rowH,
        rotation: 0,
        zIndex: zCursor++,
      };
      arranged.set(item.id, nextEl);
      if (item.type === 'map') {
        placedMapRect = { x: nextEl.x, y: nextEl.y, w: nextEl.w, h: nextEl.h };
      }
    } else {
      const leftItem = row.items[0];
      const rightItem = row.items[1];
      const leftW =
        leftItem.type === 'stops' && rightItem.type === 'gallery'
          ? 46
          : round2((SAFE_W - GAP_X) / 2);
      const rightW = round2(SAFE_W - GAP_X - leftW);

      arranged.set(leftItem.id, {
        ...leftItem,
        x: SAFE_X,
        y: clampedY,
        w: leftW,
        h: rowH,
        rotation: 0,
        zIndex: zCursor++,
      });
      arranged.set(rightItem.id, {
        ...rightItem,
        x: round2(SAFE_X + leftW + GAP_X),
        y: clampedY,
        w: rightW,
        h: rowH,
        rotation: 0,
        zIndex: zCursor++,
      });
    }

    cursorY = round2(clampedY + rowH + GAP_Y);
  }

  const stickerSlots = [
    { x: 75, y: 11, w: 16, h: 12, rot: 8 },
    { x: 7, y: 78, w: 16, h: 12, rot: -7 },
    { x: 76, y: 78, w: 16, h: 12, rot: 5 },
    { x: 42, y: 79, w: 16, h: 12, rot: -4 },
  ];
  let stickerIdx = 0;
  let stampIdx = 0;

  for (const accent of accents) {
    if (accent.type === 'stamp') {
      const stampX = round2(Math.max(SAFE_X, 64 - stampIdx * 24));
      const stampY = placedMapRect
        ? round2(Math.min(SAFE_BOTTOM - 16, placedMapRect.y + placedMapRect.h - 11))
        : round2(Math.min(SAFE_BOTTOM - 16, Math.max(SAFE_TOP, cursorY)));
      arranged.set(accent.id, {
        ...accent,
        x: stampX,
        y: stampY,
        w: 24,
        h: 16,
        rotation: stampIdx % 2 === 0 ? -3 : 3,
        zIndex: zCursor++,
      });
      stampIdx += 1;
      if (!placedMapRect) {
        cursorY = round2(stampY + 18);
      }
      continue;
    }

    const slot = stickerSlots[stickerIdx % stickerSlots.length];
    const offset = Math.floor(stickerIdx / stickerSlots.length) * 4;
    stickerIdx += 1;
    arranged.set(accent.id, {
      ...accent,
      x: round2(Math.max(SAFE_X, Math.min(80, slot.x - offset))),
      y: round2(Math.max(SAFE_TOP, Math.min(SAFE_BOTTOM - slot.h, slot.y))),
      w: slot.w,
      h: slot.h,
      rotation: slot.rot,
      zIndex: zCursor++,
    });
  }

  return elements.map((el) => arranged.get(el.id) ?? el);
}

export function buildRichKeepsakeChapterDocument(
  trip: JournalTripDto,
  locale = 'en'
): JournalDocumentV1 {
  const regularDays = (trip.days ?? []).filter((d) => d.kind === 'Day');
  const firstDay = regularDays[0] ?? trip.days?.[0] ?? null;
  const isMultiDay = regularDays.length > 1;
  const firstDayId = firstDay?.dayId ?? null;
  const firstDayNumber = firstDay?.dayNumber ?? null;

  const hasPhotosForDay = (dayId: string | null): boolean => {
    if (!dayId) return trip.images.length > 0;
    return trip.images.some((img) => img.dayId === dayId);
  };

  const weatherDefaults = buildHydratedWeatherDefaults(trip, locale);
  const yearMatch = /^(\d{4})/.exec(trip.startDate ?? trip.endDate ?? '');
  const quoteAttribution = [trip.title, yearMatch?.[1]].filter(Boolean).join(' · ');

  const leftElements: JournalElement[] = [
    {
      id: createClientId(),
      type: 'map',
      x: 7,
      y: 12,
      w: 86,
      h: 43,
      rotation: 0,
      zIndex: 1,
      style: 'taped',
    },
  ];

  const firstCountry = trip.countries[0];
  if (firstCountry) {
    leftElements.push({
      id: createClientId(),
      type: 'stamp',
      x: 66,
      y: 41,
      w: 24,
      h: 17,
      rotation: -3,
      zIndex: 2,
      countryCode: firstCountry.code.toUpperCase(),
      stampStyle: 'round',
      inkColor: 'terracotta',
    });
  }

  leftElements.push({
    id: createClientId(),
    type: 'stats',
    x: 7,
    y: 60,
    w: 86,
    h: 24,
    rotation: 0,
    zIndex: 3,
    style: 'ledger',
    distanceUnit: 'km',
  });

  const day1HasPhotos = isMultiDay
    ? hasPhotosForDay(firstDayId) || trip.images.length > 0
    : trip.images.length > 0;
  const rightElements: JournalElement[] = [
    {
      id: createClientId(),
      type: 'stops',
      x: 7,
      y: 12,
      w: day1HasPhotos ? 46 : 86,
      h: 29,
      rotation: 0,
      zIndex: 1,
      scope: isMultiDay && firstDayId ? 'day' : 'all',
      dayId: isMultiDay ? firstDayId : null,
      dayNumber: isMultiDay ? firstDayNumber : null,
      layout: 'list',
    },
  ];

  if (day1HasPhotos) {
    const galleryScopedToDay = isMultiDay && Boolean(firstDayId) && hasPhotosForDay(firstDayId);
    rightElements.push({
      id: createClientId(),
      type: 'gallery',
      x: 56,
      y: 12,
      w: 37,
      h: 29,
      rotation: 0,
      zIndex: 2,
      scope: galleryScopedToDay ? 'day' : 'all',
      dayId: galleryScopedToDay ? firstDayId : null,
      dayNumber: galleryScopedToDay ? firstDayNumber : null,
      layout: 'grid',
    });
  }

  rightElements.push(
    {
      id: createClientId(),
      type: 'weather',
      x: 7,
      y: 44,
      w: 41,
      h: 19,
      rotation: 0,
      zIndex: 3,
      condition: weatherDefaults.condition,
      tempHighC: weatherDefaults.tempHighC,
      tempLowC: weatherDefaults.tempLowC,
      unit: weatherDefaults.unit,
      locationLabel: weatherDefaults.locationLabel,
      dateLabel: weatherDefaults.dateLabel,
    },
    {
      id: createClientId(),
      type: 'quote',
      x: 51,
      y: 44,
      w: 42,
      h: 19,
      rotation: 0,
      zIndex: 4,
      text: '',
      attribution: quoteAttribution,
      style: 'serif',
    },
    {
      id: createClientId(),
      type: 'note',
      x: 7,
      y: 66,
      w: 86,
      h: 24,
      rotation: 0,
      zIndex: 5,
      text: trip.note ?? '',
      fontScale: 1.0,
      variant: 'lined',
      showHeading: true,
      fontFamily: 'serif',
    }
  );

  const generatedDayKeys: string[] = ['intro'];
  if (firstDayId) {
    generatedDayKeys.push(firstDayId);
  }

  const pages: JournalPageDoc[] = [
    {
      id: createClientId(),
      dayId: firstDayId,
      dayNumber: firstDayNumber,
      elements: leftElements,
    },
    {
      id: createClientId(),
      dayId: firstDayId,
      dayNumber: firstDayNumber,
      elements: rightElements,
    },
  ];

  for (const day of regularDays.slice(1)) {
    if (pages.length >= MAX_PAGES) break;
    const dayPhotos = hasPhotosForDay(day.dayId);
    const dayStopLocation =
      trip.stops.find((s) => s.dayId === day.dayId)?.title ??
      weatherDefaults.locationLabel;

    const dayElements: JournalElement[] = [
      {
        id: createClientId(),
        type: 'stops',
        x: 7,
        y: 12,
        w: dayPhotos ? 47 : 86,
        h: 32,
        rotation: 0,
        zIndex: 1,
        scope: 'day',
        dayId: day.dayId,
        dayNumber: day.dayNumber,
        layout: 'list',
      },
    ];

    if (dayPhotos) {
      dayElements.push({
        id: createClientId(),
        type: 'gallery',
        x: 57,
        y: 12,
        w: 36,
        h: 32,
        rotation: 0,
        zIndex: 2,
        scope: 'day',
        dayId: day.dayId,
        dayNumber: day.dayNumber,
        layout: 'grid',
      });
    }

    dayElements.push(
      {
        id: createClientId(),
        type: 'weather',
        x: 7,
        y: 47,
        w: 41,
        h: 18,
        rotation: 0,
        zIndex: 3,
        condition: weatherDefaults.condition,
        tempHighC: weatherDefaults.tempHighC,
        tempLowC: weatherDefaults.tempLowC,
        unit: weatherDefaults.unit,
        locationLabel: dayStopLocation,
        dateLabel: day.date ?? weatherDefaults.dateLabel,
      },
      {
        id: createClientId(),
        type: 'quote',
        x: 51,
        y: 47,
        w: 42,
        h: 18,
        rotation: 0,
        zIndex: 4,
        text: '',
        attribution: day.dayNumber ? `Day ${day.dayNumber}` : trip.title,
        style: 'minimal',
      },
      {
        id: createClientId(),
        type: 'note',
        x: 7,
        y: 68,
        w: 86,
        h: 22,
        rotation: 0,
        zIndex: 5,
        text: '',
        fontScale: 1.0,
        variant: 'lined',
        showHeading: true,
        fontFamily: 'serif',
      }
    );

    pages.push({
      id: createClientId(),
      dayId: day.dayId,
      dayNumber: day.dayNumber,
      elements: dayElements,
    });
    generatedDayKeys.push(day.dayId);
  }

  return {
    version: 1,
    generatedDayKeys,
    pages,
  };
}
