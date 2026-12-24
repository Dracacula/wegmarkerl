import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { FOCUS } from '../../config/shell';
import { PILL_GREEN, PILL_OUTLINE } from '../sharingStyles';

const TONES = { green: PILL_GREEN, outline: PILL_OUTLINE } as const;

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  tone: keyof typeof TONES;
  height: CSSProperties['height'];
  pending?: boolean;
  icon?: ReactNode;
}

export function NoteButton({ tone, height, pending = false, icon, children, ...props }: Props) {
  return (
    <button
      type="button"
      {...props}
      aria-busy={pending || undefined}
      className={`inline-flex items-center justify-center gap-1.5 rounded-full border-0 px-3.5 font-sans text-[13px] font-semibold disabled:opacity-60 ${FOCUS}`}
      style={{ ...TONES[tone], minHeight: height }}
    >
      {pending ? <Loader2 aria-hidden="true" width={14} height={14} className="shrink-0 motion-safe:animate-spin" /> : icon}
      {children}
    </button>
  );
}

export function NoteAlert({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="m-0 font-sans text-[12.5px] font-semibold text-[var(--book-danger-ink)]">
      {children}
    </p>
  );
}
