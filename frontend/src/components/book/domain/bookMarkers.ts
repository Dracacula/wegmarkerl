import { MARKER_CATALOG, TAB_COLOURS, stickyDesignOf } from './catalog';
import type { StickyDesign } from './chapterTypes';
import type { SharedJournalMarkerDto } from '@/lib/types';
import { clampSticky } from './markerGeometry';

export type JournalMarkerKind = 'ribbon' | 'tab' | 'sticky';

export interface JournalMarkerAnchor {
  chapterTripId?: string;
  pageId?: string;
  frontMatter?: string;
}

export interface JournalMarker {
  id: string;
  kind: JournalMarkerKind;
  anchor: JournalMarkerAnchor;
  edge?: string;
  offset?: number;
  colour?: string;
  text?: string;
  x?: number;
  y?: number;
  w?: number;
  rotation?: number;
  tint?: string;
  design?: StickyDesign;
  header?: boolean;
  title?: string;
}

const MAX_ID_CHARS = 64;
export const MAX_TAB_TEXT_CHARS = 80;
const MAX_OFFSET = 100;

/** The longest text a marker of this kind keeps; a ribbon has none. */
export const markerTextMax = (kind: JournalMarkerKind): number => (kind === 'sticky' ? MARKER_CATALOG.stickyTextMax : kind === 'tab' ? MAX_TAB_TEXT_CHARS : 0);
/** Ribbons hang from the top; one saved on a side edge keeps to that side of the page. */
const RIBBON_SIDE_OFFSET: Partial<Record<string, number>> = { left: 6, right: 94 };
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isRecord = (raw: unknown): raw is Record<string, unknown> => !!raw && typeof raw === 'object' && !Array.isArray(raw);
const finite = (raw: unknown): raw is number => typeof raw === 'number' && Number.isFinite(raw);
const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
const oneOf = (raw: unknown, allowed: readonly string[], fallback: string): string =>
  typeof raw === 'string' && allowed.includes(raw) ? raw : fallback;

function id(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || raw.trim() === '' || raw.length > MAX_ID_CHARS || raw.includes('\0')) return undefined;
  return raw;
}

function text(raw: unknown, max: number): string | undefined {
  return typeof raw === 'string' ? raw.replaceAll('\0', '').slice(0, max) : undefined;
}

function anchorOf(raw: unknown, kind: JournalMarkerKind): JournalMarkerAnchor | undefined {
  if (!isRecord(raw)) return undefined;
  const { chapterTripId, frontMatter, pageId } = raw;
  const hasChapter = chapterTripId !== undefined && chapterTripId !== null;
  const hasFront = frontMatter !== undefined && frontMatter !== null;
  if (hasChapter === hasFront) return undefined;
  const hasPage = pageId !== undefined && pageId !== null;

  if (hasFront) {
    if (hasPage || typeof frontMatter !== 'string' || !MARKER_CATALOG.frontMatter.includes(frontMatter)) return undefined;
    return { frontMatter };
  }
  if (typeof chapterTripId !== 'string' || !GUID.test(chapterTripId)) return undefined;
  if (!hasPage) return kind === 'tab' ? { chapterTripId } : undefined;
  const page = id(pageId);
  return page === undefined ? undefined : { chapterTripId, pageId: page };
}

function edgeMarker(base: Pick<JournalMarker, 'id' | 'kind' | 'anchor'>, raw: Record<string, unknown>): JournalMarker | undefined {
  if (typeof raw.edge !== 'string' || !MARKER_CATALOG.edges.includes(raw.edge) || !finite(raw.offset)) return undefined;
  const label = base.kind === 'tab' ? text(raw.text, MAX_TAB_TEXT_CHARS) : undefined;
  return {
    ...base,
    edge: base.kind === 'ribbon' ? 'top' : raw.edge,
    offset: (base.kind === 'ribbon' ? RIBBON_SIDE_OFFSET[raw.edge] : undefined) ?? clamp(raw.offset, 0, MAX_OFFSET),
    colour: oneOf(raw.colour, TAB_COLOURS, TAB_COLOURS[0]),
    ...(label !== undefined ? { text: label } : {}),
  };
}

function sticky(base: Pick<JournalMarker, 'id' | 'kind' | 'anchor'>, raw: Record<string, unknown>): JournalMarker | undefined {
  const limits = MARKER_CATALOG.sticky;
  const body = text(raw.text, MARKER_CATALOG.stickyTextMax);
  if (body === undefined || !finite(raw.x) || !finite(raw.y) || !finite(raw.w) || !finite(raw.rotation)) return undefined;

  const design = stickyDesignOf(raw.design);
  const title = text(raw.title, MARKER_CATALOG.stickyTitleMax);

  return {
    ...base,
    text: body,
    ...(design ? { design } : {}),
    ...(typeof raw.header === 'boolean' ? { header: raw.header } : {}),
    ...(title !== undefined ? { title } : {}),
    tint: oneOf(raw.tint, MARKER_CATALOG.stickyTints, MARKER_CATALOG.stickyTints[0]),
    ...clampSticky({ x: raw.x, y: raw.y, w: raw.w }),
    rotation: clamp(raw.rotation, limits.minRotation, limits.maxRotation),
  };
}

export function sanitizeMarkers(raw: unknown): JournalMarker[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const markers: JournalMarker[] = [];
  for (const entry of raw) {
    if (markers.length >= MARKER_CATALOG.max) break;
    if (!isRecord(entry)) continue;
    const markerId = id(entry.id);
    const kind = entry.kind;
    if (markerId === undefined || seen.has(markerId)) continue;
    if (typeof kind !== 'string' || !MARKER_CATALOG.kinds.includes(kind)) continue;
    const anchor = anchorOf(entry.anchor, kind as JournalMarkerKind);
    if (!anchor) continue;
    const base = { id: markerId, kind: kind as JournalMarkerKind, anchor };
    const marker = kind === 'sticky' ? sticky(base, entry) : edgeMarker(base, entry);
    if (!marker) continue;
    seen.add(markerId);
    markers.push(marker);
  }
  return markers;
}

/** Share links carry markers already filtered to the one chapter; they get the book's rules all the same. */
export function sharedMarkers(dtos: readonly SharedJournalMarkerDto[], tripId: string): JournalMarker[] {
  return sanitizeMarkers(
    dtos.map(({ pageId, ...rest }) => ({
      ...Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== null)),
      anchor: pageId === null ? { chapterTripId: tripId } : { chapterTripId: tripId, pageId },
    }))
  );
}
