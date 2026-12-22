import type { JournalTripDto } from '@/lib/types';
import { CHAPTER_LIMITS } from '../config/stage';
import { createDefaultElement, type JournalDocumentV2, type JournalElement, type JournalElementType, type JournalPageDocV2, type StickerId } from './chapterDocument';
import { findDay, imagesForScope, stopsForScope } from './dayScope';
import { suggestLayouts } from './catalog';
import { clampMove } from './geometry';
import { commitPageElements } from './reparent';
import { ELEMENT_DEFAULTS } from '../config/elementStyles';

/** What distinguishes two tray items of one type: the country of a stamp, the pack entry of a sticker. */
export interface TrayAddOptions {
  countryCode?: string;
  stickerId?: StickerId;
  attachmentId?: string;
}

export interface TrayContext {
  doc: JournalDocumentV2;
  page: JournalPageDocV2;
  trip: JournalTripDto;
}

export interface TrayReason {
  key: string;
  values?: Record<string, string>;
}

export interface TrayItemStatus {
  disabled: boolean;
  reason?: TrayReason;
}

const ENABLED: TrayItemStatus = { disabled: false };

export function trayOptionValue(type: JournalElementType, opts?: TrayAddOptions): string | undefined {
  if (type === 'stamp') return opts?.countryCode;
  if (type === 'sticker') return opts?.stickerId;
  return undefined;
}

export function trayOptionsFrom(type: string, value: string | undefined): TrayAddOptions | undefined {
  if (!value) return undefined;
  if (type === 'stamp') return { countryCode: value };
  if (type === 'sticker') return { stickerId: value as StickerId };
  return undefined;
}

function allElements(doc: JournalDocumentV2): JournalElement[] {
  return doc.pages.flatMap((page) => page.elements);
}

/** Map once per chapter, stamp once per country and only for a country the trip has reached, and no more than a page holds. */
export function trayItemStatus(type: JournalElementType, opts: TrayAddOptions | undefined, { doc, page, trip }: TrayContext): TrayItemStatus {
  if (page.elements.length >= CHAPTER_LIMITS.elementsPerPage) return { disabled: true, reason: { key: 'book.tray.reason.pageFull' } };
  if (type === 'map' && allElements(doc).some((el) => el.type === 'map')) {
    return { disabled: true, reason: { key: 'book.tray.reason.mapUsed' } };
  }
  if (type === 'stamp') {
    const code = opts?.countryCode?.toUpperCase();
    if (!code) return { disabled: true, reason: { key: 'book.tray.reason.noCountry' } };
    if (allElements(doc).some((el) => el.type === 'stamp' && el.countryCode?.toUpperCase() === code)) {
      return { disabled: true, reason: { key: 'book.tray.reason.stampUsed', values: { country: code } } };
    }
    const country = trip.countries.find((c) => c.code.toUpperCase() === code);
    if (!country || country.state === 'Planned') {
      return { disabled: true, reason: { key: 'book.tray.reason.stampLocked', values: { country: code } } };
    }
  }
  return ENABLED;
}

function coordinates(lat: number, lon: number): string {
  return `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
}

function overridesFor(type: JournalElementType, opts: TrayAddOptions | undefined, { page, trip }: TrayContext): Record<string, unknown> {
  const day = findDay(trip, page.dayId, page.dayNumber);
  switch (type) {
    case 'map':
      return page.dayId ? { dayId: page.dayId } : {};
    case 'stamp':
      return { countryCode: opts?.countryCode?.toUpperCase() ?? null };
    case 'sticker':
      return opts?.stickerId ? { stickerId: opts.stickerId } : {};
    case 'photo':
      return { attachmentId: opts?.attachmentId ?? '' };
    case 'weather': {
      // A past day shows its stored snapshot; without one the plate stays empty rather than inventing a forecast.
      const weather = day?.weather;
      return {
        condition: weather?.condition ?? ELEMENT_DEFAULTS.weather.condition,
        tempHighC: weather?.tempMaxC ?? null,
        tempLowC: weather?.tempMinC ?? null,
        locationLabel: weather?.locationLabel ?? '',
        dateLabel: weather?.date ?? day?.date ?? '',
      };
    }
    case 'location-pin': {
      const stop = stopsForScope(trip, 'day', page.dayId, page.dayNumber).find((s) => s.latitude !== null && s.longitude !== null);
      return stop ? { stopId: stop.stopId ?? null, label: stop.title, coordinates: coordinates(stop.latitude!, stop.longitude!) } : {};
    }
    default:
      return {};
  }
}

/** The element a tray item becomes on this page, still without a place. */
export function buildTrayElement(type: JournalElementType, opts: TrayAddOptions | undefined, ctx: TrayContext): JournalElement {
  return createDefaultElement(type, ctx.page, overridesFor(type, opts, ctx) as never);
}

/** Drops the element where the pointer let go; a dropped item is free, never bound to a layout slot. */
export function placeElementAt(element: JournalElement, box: { x: number; y: number }): JournalElement {
  const { slotId: _slot, ...free } = element;
  return { ...free, ...clampMove({ x: box.x, y: box.y, w: element.w, h: element.h }) } as JournalElement;
}

export function addElementToPage(doc: JournalDocumentV2, pageId: string, element: JournalElement): JournalDocumentV2 {
  const page = doc.pages.find((p) => p.id === pageId);
  if (!page || page.elements.length >= CHAPTER_LIMITS.elementsPerPage) return doc;
  return commitPageElements(doc, pageId, [...page.elements, element]);
}

/** Layouts the Assist mode suggests for a day page, from what the trip holds for that day. */
export function suggestedLayoutIds({ page, trip }: Pick<TrayContext, 'page' | 'trip'>): string[] {
  const day = findDay(trip, page.dayId, page.dayNumber);
  const photos = imagesForScope(trip, 'day', page.dayId, page.dayNumber).length;
  const stops = stopsForScope(trip, 'day', page.dayId, page.dayNumber).length > 0;
  return suggestLayouts(photos, stops, day?.hasTicket === true);
}
