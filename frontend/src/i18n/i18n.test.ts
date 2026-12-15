import { describe, expect, it } from 'vitest';
import en from './en.json';
import de from './de.json';

function flattenKeys(obj: Record<string, unknown>, prefix = ''): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(obj)) {
    const nextKey = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(result, flattenKeys(value as Record<string, unknown>, nextKey));
    } else if (typeof value === 'string') {
      result[nextKey] = value;
    }
  }
  return result;
}

function extractPlaceholders(str: string): string[] {
  const matches = str.match(/\{\{?\s*[\w.]+\s*\}?\}/g) ?? [];
  return [...matches].sort();
}

describe('i18n EN/DE parity', () => {
  const enFlat = flattenKeys(en);
  const deFlat = flattenKeys(de);
  const enKeys = Object.keys(enFlat).sort();
  const deKeys = Object.keys(deFlat).sort();

  it('has identical key sets in en.json and de.json', () => {
    const missingInDe = enKeys.filter((k) => !(k in deFlat));
    const missingInEn = deKeys.filter((k) => !(k in enFlat));
    expect(missingInDe).toEqual([]);
    expect(missingInEn).toEqual([]);
  });

  it('has identical interpolation placeholders for every key', () => {
    for (const key of enKeys) {
      const enVars = extractPlaceholders(enFlat[key]);
      const deVars = extractPlaceholders(deFlat[key] ?? '');
      expect(deVars, `Placeholder mismatch for key "${key}"`).toEqual(enVars);
    }
  });

  it('has no empty translation values', () => {
    for (const key of enKeys) {
      expect(enFlat[key].trim().length, `Empty EN value at ${key}`).toBeGreaterThan(0);
      expect(deFlat[key].trim().length, `Empty DE value at ${key}`).toBeGreaterThan(0);
    }
  });

  it('uses informal German ("du") instead of formal "Sie"', () => {
    for (const [key, val] of Object.entries(deFlat)) {
      expect(val, `Formal "Sie" found in de.json at "${key}"`).not.toMatch(/\bSie\b|\bIhnen\b|\bIhr(e|en|em|es)?\b/);
    }
  });
});
