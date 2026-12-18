import { FOCUS } from '../config/shell';

export const FIELD = (sheet: boolean) =>
  `w-full rounded-[10px] border-0 px-3 text-[13px] ${sheet ? 'h-12' : 'h-10'} ${FOCUS}`;
export const FIELD_STYLE = { background: 'var(--book-paper-warm)', color: 'var(--book-ink)', boxShadow: 'inset 0 0 0 1px var(--book-rule-strong)' } as const;

export const LABEL = 'mb-1.5 block text-[13px] font-semibold text-[var(--book-ink)]';
export const SUBTLE = 'text-[12.5px] leading-[1.4] text-[var(--book-ink-3)]';

export const PILL = (sheet: boolean) =>
  `inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border-0 px-3.5 text-[13px] font-semibold ${sheet ? 'h-11' : 'h-8'} ${FOCUS}`;
export const PILL_OUTLINE = { background: 'var(--book-pop)', color: 'var(--book-ink)', boxShadow: 'inset 0 0 0 1px var(--book-rule-strong)' } as const;
export const PILL_GREEN = { background: 'var(--book-green)', color: 'var(--book-on-green)' } as const;
export const PILL_DANGER = { background: 'var(--book-danger-ink)', color: '#fff' } as const;
export const PILL_COPIED = { background: 'var(--book-green-soft)', color: 'var(--book-green-ink)', boxShadow: 'inset 0 0 0 1px var(--book-green)' } as const;

export const WIDE_BUTTON = (sheet: boolean) =>
  `flex w-full items-center justify-center gap-2 rounded-full border-0 text-sm font-semibold disabled:opacity-60 ${sheet ? 'h-12' : 'h-10'} ${FOCUS}`;
