import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';

const DEPTH = 'backDepth';
/** After the router has pushed its own entry, should what closed also have led to another page. */
const RECONCILE_MS = 50;
/** Longer than a panel takes to fade out. */
const CLOSING_MS = 450;

interface BackLayers {
  add(): () => void;
  settle(): void;
  listen(): () => void;
}

const depth = () => Number(window.history.state?.[DEPTH] ?? 0);

/** Back does what Escape does: every layer already closes on it, the innermost first. */
function pressEscape() {
  (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
}

/** One history entry per open layer, all with the address and router key of the page below them. */
function createBackLayers(routerKey: () => string): BackLayers {
  let open = 0;
  let travelling = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const reconcile = () => {
    if (travelling) return;
    const entries = depth();
    for (let next = entries + 1; next <= open; next += 1) window.history.pushState({ ...window.history.state, [DEPTH]: next }, '');
    if (entries > open) {
      travelling = true;
      window.history.go(open - entries);
    }
  };
  const schedule = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(reconcile, ms);
  };

  const onPopState = (event: PopStateEvent) => {
    const ours = travelling;
    travelling = false;
    if ((event.state?.key ?? 'default') !== routerKey()) return;
    // The router must not see a step within the page: its guard for unsaved work would answer it with a reload.
    event.stopImmediatePropagation();
    const closes = !ours && depth() < open;
    if (closes) pressEscape();
    schedule(closes ? CLOSING_MS : RECONCILE_MS);
  };

  return {
    add: () => {
      open += 1;
      schedule(0);
      return () => {
        open -= 1;
        schedule(RECONCILE_MS);
      };
    },
    settle: () => schedule(RECONCILE_MS),
    listen: () => {
      // Capture runs before the router's own listener on window.
      window.addEventListener('popstate', onPopState, true);
      return () => {
        window.removeEventListener('popstate', onPopState, true);
        clearTimeout(timer);
      };
    },
  };
}

const BackLayersContext = createContext<BackLayers | null>(null);

/**
 * Within it Back closes open dialogs, panels and menus before it leaves the page. In a browser only some pages have
 * it; in the Android app it is around all of them, and a page's own then has nothing to add.
 */
export function BackLayersProvider({ children }: { children: ReactNode }) {
  return useContext(BackLayersContext) ? children : <OutermostBackLayers>{children}</OutermostBackLayers>;
}

function OutermostBackLayers({ children }: { children: ReactNode }) {
  const { key } = useLocation();
  const routerKey = useRef(key);
  routerKey.current = key;
  const [layers] = useState(() => createBackLayers(() => routerKey.current));
  useEffect(() => layers.listen(), [layers]);
  // A link inside a panel leaves the panel's entry behind on the page it was on.
  useEffect(() => layers.settle(), [layers, key]);
  return <BackLayersContext.Provider value={layers}>{children}</BackLayersContext.Provider>;
}

/** For a dialog that answers a navigation itself. */
export function WithoutBackLayers({ children }: { children: ReactNode }) {
  return <BackLayersContext.Provider value={null}>{children}</BackLayersContext.Provider>;
}

/** Call it from something that is mounted only while it is open and closes on Escape. */
export function useBackLayer(): void {
  const layers = useContext(BackLayersContext);
  useEffect(() => layers?.add(), [layers]);
}

export function BackLayer(): null {
  useBackLayer();
  return null;
}
