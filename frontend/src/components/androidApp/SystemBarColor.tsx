import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useTheme } from '@/theme/ThemeProvider';
import { androidApp, isAndroidApp } from '@/lib/androidApp';
import { screenTopColor } from './screenTopColor';

const SETTLE_MS = 120;

function Reporter() {
  const { pathname } = useLocation();
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    let reported: string | null = null;
    let current = true;
    const report = () => {
      if (!current) return;
      const color = screenTopColor();
      if (!color || color === reported) return;
      reported = color;
      void androidApp.setTheme(resolvedTheme === 'dark', color);
    };

    // Reading a colour makes the browser lay out the page, which would slow down a page that is just moving.
    let timer: number | undefined;
    const observer = new MutationObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(report, SETTLE_MS);
    });
    observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    // ThemeProvider switches the CSS variables in an effect that runs after this one.
    queueMicrotask(report);
    return () => {
      current = false;
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [pathname, resolvedTheme]);

  return null;
}

export function SystemBarColor() {
  return isAndroidApp() ? <Reporter /> : null;
}
