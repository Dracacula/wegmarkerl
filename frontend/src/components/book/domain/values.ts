export const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

export const isRecord = (raw: unknown): raw is Record<string, unknown> => !!raw && typeof raw === 'object' && !Array.isArray(raw);

export function parseRecord(json: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(json);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export const finite = (raw: unknown): raw is number => typeof raw === 'number' && Number.isFinite(raw);

export function cleanText(raw: unknown, max: number): string | undefined {
  return typeof raw === 'string' ? raw.replaceAll('\0', '').slice(0, max) : undefined;
}

export function oneOf<T extends string, F>(raw: unknown, allowed: readonly T[], fallback: F): T | F {
  return typeof raw === 'string' && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback;
}

export function topZ(elements: readonly { zIndex: number }[]): number {
  return elements.reduce((top, el) => (el.zIndex > top ? el.zIndex : top), 0);
}

export function trimmedOrNull(raw: unknown): string | null {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  return trimmed || null;
}

export const idString = (raw: unknown, max: number): string | null => (typeof raw === 'string' && raw.length <= max ? trimmedOrNull(raw) : null);
