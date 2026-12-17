import { useEffect, useState } from 'react';

function readDark(): boolean {
  return typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
}

/** The ThemeProvider toggles `dark` on the root; reading it keeps the stage usable without the provider (share viewer, tests). */
export function useIsDark(): boolean {
  const [dark, setDark] = useState(readDark);
  useEffect(() => {
    setDark(readDark());
    const observer = new MutationObserver(() => setDark(readDark()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);
  return dark;
}
