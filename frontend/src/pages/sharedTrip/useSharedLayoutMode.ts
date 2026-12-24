import { useEffect, useRef, useState } from 'react';
import { useBreakpoint } from '@/lib/useBreakpoint';
import type { ItineraryLayoutMode } from '@/components/layout/TripLayout';

export function useSharedLayoutMode() {
  const breakpoint = useBreakpoint();
  const [layoutMode, setLayoutMode] = useState<ItineraryLayoutMode>(() =>
    breakpoint === 'desktop' ? 'split' : 'list'
  );
  const userChoseLayoutRef = useRef(false);

  useEffect(() => {
    if (userChoseLayoutRef.current) return;
    if (breakpoint === 'desktop') setLayoutMode('split');
    else if (breakpoint === 'tablet') setLayoutMode('list');
  }, [breakpoint]);

  const chooseLayoutMode = (nextMode: ItineraryLayoutMode) => {
    userChoseLayoutRef.current = true;
    setLayoutMode(nextMode);
  };

  return [layoutMode, chooseLayoutMode] as const;
}
