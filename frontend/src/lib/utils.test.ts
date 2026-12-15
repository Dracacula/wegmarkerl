import { describe, expect, it } from 'vitest';
import { cn } from './utils';

describe('cn', () => {
  it('joins truthy class values and drops falsy ones', () => {
    expect(cn('a', false, null, undefined, '', 'b', { c: true, d: false }, ['e'])).toBe('a b c e');
  });

  it('returns an empty string when nothing is passed', () => {
    expect(cn()).toBe('');
  });

  it('lets later Tailwind utilities override conflicting earlier ones', () => {
    expect(cn('inline-flex px-2', 'hidden px-4')).toBe('hidden px-4');
  });

  it('keeps responsive/custom variants independent from the base utility', () => {
    expect(cn('inline-flex', 'hidden sm:inline-flex')).toBe('hidden sm:inline-flex');
    expect(cn('h-9 coarse:h-10', 'h-8')).toBe('coarse:h-10 h-8');
  });

  it('treats arbitrary CSS-variable colors and font sizes as separate groups', () => {
    expect(cn('text-sm text-[var(--ink-primary)]', 'text-[13px]')).toBe(
      'text-[var(--ink-primary)] text-[13px]'
    );
    expect(cn('bg-[var(--surface-inset)]', 'bg-[var(--surface)]')).toBe('bg-[var(--surface)]');
  });

  it('keeps unknown (Atlas) utility classes untouched', () => {
    expect(cn('atlas-interactive atlas-popover', 'atlas-interactive')).toContain('atlas-popover');
  });
});
