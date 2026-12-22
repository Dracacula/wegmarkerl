import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import type { StampSilhouette } from '../../../config/stampSilhouettes';
import { viewBoxOf } from '../StampShapes';

export function StampSvg({ sil, className, design, children }: { sil: StampSilhouette; className?: string; design?: 'visa'; children: ReactNode }) {
  return (
    <svg viewBox={viewBoxOf(sil)} data-stamp-design={design} className={cn('w-full h-full overflow-visible select-none', className)} aria-hidden="true">
      {children}
    </svg>
  );
}
