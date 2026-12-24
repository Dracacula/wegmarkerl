import { useEffect, useState } from 'react';

/** Counts up when web fonts arrive, because text measured before that has other widths. */
export function useFontEpoch(): number {
  const [epoch, setEpoch] = useState(0);
  useEffect(() => {
    const fonts = document.fonts;
    if (!fonts?.addEventListener) return;
    const onLoaded = () => setEpoch((current) => current + 1);
    fonts.addEventListener('loadingdone', onLoaded);
    return () => fonts.removeEventListener('loadingdone', onLoaded);
  }, []);
  return epoch;
}
