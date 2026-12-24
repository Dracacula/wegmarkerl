import type { ReactNode } from 'react';

export function PageHeading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <>
      <h1 className="text-[28px] leading-[1.2] font-bold tracking-tight text-[var(--ink-primary)]">{title}</h1>
      {children && <p className="text-sm text-[var(--ink-muted)] mt-1.5">{children}</p>}
    </>
  );
}
