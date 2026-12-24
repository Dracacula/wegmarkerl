import { useEffect, useState } from 'react';

function readDark(): boolean {
  return typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
}

/** Must work without ThemeProvider (share viewer). */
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
