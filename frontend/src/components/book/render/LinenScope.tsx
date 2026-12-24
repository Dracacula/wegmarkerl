import type { CSSProperties, ReactNode } from 'react';
import { coverLinenColor } from '../config/frontMatter';

export function LinenScope({ linen, children }: { linen: string; children: ReactNode }) {
  return (
    <div className="contents" style={{ '--book-linen': coverLinenColor(linen) } as CSSProperties}>
      {children}
    </div>
  );
}
