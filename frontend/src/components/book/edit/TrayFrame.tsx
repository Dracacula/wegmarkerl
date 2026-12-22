import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { SegmentedControl } from '@/components/ui';
import { useWheelScrollX } from '@/lib/useWheelScrollX';
import { TRAY } from '../config/tray';
import { useEdgeFade } from './useEdgeFade';

export type TrayVariant = 'desk' | 'sheet' | 'side';

export interface TrayTab {
  id: string;
  label: string;
  /** Names the tab to assistive tech and as its tooltip, where the visible text is shorter. */
  description?: string;
  icon?: ReactNode;
}

export interface TrayPanelContext {
  /** Sheet or side column: controls reach the touch size. */
  touch: boolean;
  /** Controls wrap onto further rows instead of scrolling sideways. */
  wrap: boolean;
}

interface TrayFrameProps {
  variant: TrayVariant;
  tabs: readonly TrayTab[];
  active: string;
  onSelect(id: string): void;
  /** Names the region. */
  label: string;
  /** Counts up whenever the toolbox is asked to open fully. */
  expandRequest?: number;
  rootAttrs?: Record<`data-${string}`, string>;
  children(context: TrayPanelContext): ReactNode;
}

const FOCUS = 'outline-offset-1 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]';

/** Scrolls a row just far enough that `item` is clear of its faded edges. */
function reveal(row: HTMLElement, item: Element) {
  const box = item.getBoundingClientRect();
  const { left, right } = row.getBoundingClientRect();
  const cutStart = left + TRAY.edgeFadePx - box.left;
  const cutEnd = box.right - (right - TRAY.edgeFadePx);
  if (cutStart > 0) row.scrollLeft -= cutStart;
  else if (cutEnd > 0) row.scrollLeft += cutEnd;
}

/** The toolbox's chrome: the desk tray, the phone sheet or the side column, with a tab row and one panel. What the tabs hold is the caller's. */
export function TrayFrame({ variant, tabs, active, onSelect, label, expandRequest = 0, rootAttrs, children }: TrayFrameProps) {
  const { t } = useTranslation();
  const tabsWheel = useWheelScrollX();
  const panelWheel = useWheelScrollX();
  const tabsFade = useEdgeFade();
  const tabRow = useRef<HTMLDivElement | null>(null);
  const tabsRef = useCallback((node: HTMLDivElement | null) => {
    tabRow.current = node;
    tabsWheel(node);
    tabsFade.ref(node);
  }, [tabsWheel, tabsFade.ref]);
  useLayoutEffect(() => {
    const row = tabRow.current;
    const tab = row?.querySelector('[aria-selected="true"]');
    if (row && tab) reveal(row, tab);
  }, [active]);
  const [expanded, setExpanded] = useState(false);
  const dragStart = useRef<number | null>(null);
  const dragged = useRef(false);
  useEffect(() => {
    if (expandRequest > 0) setExpanded(true);
  }, [expandRequest]);

  const pressing = useRef(false);
  const onPanelPress = () => {
    pressing.current = true;
    const lift = () => (pressing.current = false);
    window.addEventListener('pointerup', lift, { capture: true, once: true });
    window.addEventListener('pointercancel', lift, { capture: true, once: true });
  };

  const metrics = TRAY[variant];
  const sheet = variant === 'sheet';
  const side = variant === 'side';
  const touch = sheet || side;
  const wrapped = side || (sheet && expanded);
  const panelFade = useEdgeFade(undefined, wrapped ? 'y' : 'x');
  const panelRef = useCallback((node: HTMLElement | null) => {
    panelWheel(node);
    panelFade.ref(node);
  }, [panelWheel, panelFade.ref]);

  const onHandleDown = (event: PointerEvent) => {
    dragStart.current = event.clientY;
    dragged.current = false;
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const onHandleUp = (event: PointerEvent) => {
    const start = dragStart.current;
    dragStart.current = null;
    if (start === null) return;
    const dy = event.clientY - start;
    if (Math.abs(dy) < TRAY.sheet.handle.dragPx) return;
    dragged.current = true;
    setExpanded(dy < 0);
  };

  return (
    <div
      role="region"
      aria-label={label}
      data-testid="tray"
      data-variant={variant}
      {...rootAttrs}
      className={`relative flex flex-col ${side ? 'h-full min-h-0' : ''}`}
      style={{
        background: 'var(--book-grain), var(--book-tray)',
        color: 'var(--book-ink)',
        borderStyle: 'solid',
        borderColor: 'var(--book-rule-strong)',
        borderWidth: side ? '0 0 0 1px' : sheet ? '1px 1px 0' : '1px 0 0',
        boxShadow: side ? 'var(--book-shadow-tray-side)' : 'var(--book-shadow-tray)',
        borderRadius: sheet ? `${TRAY.sheet.radius}px ${TRAY.sheet.radius}px 0 0` : undefined,
        paddingBottom: sheet ? 'var(--safe-bottom)' : undefined,
        height: variant === 'desk' ? TRAY.desk.h : undefined,
        maxHeight: sheet ? TRAY.sheet.maxHeight : undefined,
      }}
    >
      {sheet && (
        <button
          type="button"
          data-testid="tray-handle"
          aria-label={t('book.tray.toggle')}
          aria-expanded={expanded}
          onPointerDown={onHandleDown}
          onPointerUp={onHandleUp}
          onPointerCancel={() => (dragStart.current = null)}
          onClick={() => {
            if (dragged.current) dragged.current = false;
            else setExpanded((e) => !e);
          }}
          className={`mx-auto flex h-5 w-24 items-center justify-center border-0 bg-transparent p-0 ${FOCUS}`}
          style={{ touchAction: 'none' }}
        >
          <i className="block rounded-[3px]" style={{ width: TRAY.sheet.handle.w, height: TRAY.sheet.handle.h, background: 'var(--book-pencil)' }} />
        </button>
      )}
      <div
        className="flex flex-none items-center border-b border-[var(--book-rule)]"
        style={{ height: metrics.tabsH, padding: touch ? '0 10px' : '0 20px' }}
      >
        <SegmentedControl
          tabs
          tone="paper"
          size="roomy"
          ariaLabel={t('book.tray.tabs')}
          controls="tray-panel"
          value={active}
          onValueChange={onSelect}
          scroll
          listRef={tabsRef}
          listStyle={tabsFade.style}
          options={tabs.map((tab) => ({
            value: tab.id,
            id: `tray-tab-${tab.id}`,
            testId: `tray-tab-${tab.id}`,
            ariaLabel: tab.description ?? tab.label,
            title: tab.description,
            label: (
              <>
                {tab.icon}
                {tab.label}
              </>
            ),
          }))}
        />
      </div>
      <div
        key={active}
        ref={panelRef}
        role="tabpanel"
        id="tray-panel"
        aria-labelledby={`tray-tab-${active}`}
        data-testid="tray-panel"
        data-expanded={sheet ? expanded : undefined}
        className={`flex min-h-0 ${wrapped ? 'flex-wrap content-start overflow-y-auto overflow-x-hidden overscroll-contain [scrollbar-width:thin]' : 'overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none]'} ${sheet ? '' : 'flex-1'}`}
        style={{
          ...panelFade.style,
          padding: metrics.rowPad,
          gap: metrics.rowGap,
          height: sheet && !expanded ? TRAY.sheet.rowH : undefined,
          minHeight: sheet && expanded ? TRAY.sheet.rowH : undefined,
        }}
        onPointerDownCapture={onPanelPress}
        onFocus={(event) => {
          if (!wrapped && !pressing.current) reveal(event.currentTarget, event.target);
        }}
      >
        {children({ touch, wrap: wrapped })}
      </div>
    </div>
  );
}
