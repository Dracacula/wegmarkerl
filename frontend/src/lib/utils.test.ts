import { describe, expect, it } from 'vitest';
import { cn } from './utils';

describe('cn', () => {
  it('lets later Tailwind utilities override conflicting earlier ones', () => {
    expect(cn('inline-flex px-2', 'hidden px-4')).toBe('hidden px-4');
  });

  it('treats arbitrary CSS-variable colors and font sizes as separate groups', () => {
    expect(cn('text-sm text-[var(--ink-primary)]', 'text-[13px]')).toBe(
      'text-[var(--ink-primary)] text-[13px]'
    );
    expect(cn('bg-[var(--surface-inset)]', 'bg-[var(--surface)]')).toBe('bg-[var(--surface)]');
  });

});
