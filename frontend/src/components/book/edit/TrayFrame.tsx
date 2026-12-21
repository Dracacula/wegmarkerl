import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { SegmentedControl } from '@/components/ui';
import { useWheelScrollX } from '@/lib/useWheelScrollX';
import type { ElementTint } from '../config/elementTint';
import { TRAY } from '../config/tray';
import { useEdgeFade } from './useEdgeFade';

export type TrayVariant = 'desk' | 'sheet' | 'side';

export interface TrayTab {
  id: string;
  label: string;
  /** Names the tab to assistive tech and as its tooltip, where the visible text is shorter. */
  description?: string;
  icon?: ReactNode;
  /** The colour of the toolbox rule above the tabs while this tab is active. */
  tint?: ElementTint;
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

/** The toolbox's chrome: the desk tray, the phone sheet or the side column, with a tab row and one panel. What the tabs hold is the caller's. */
export function TrayFrame({ variant, tabs, active, onSelect, label, expandRequest = 0, rootAttrs, children }: TrayFrameProps) {
  const { t } = useTranslation();
  const tabsWheel = useWheelScrollX();
  const panelWheel = useWheelScrollX();
  const tabsFade = useEdgeFade();
  const panelFade = useEdgeFade();
  const tabsRef = useCallback((node: HTMLDivElement | null) => {
    tabsWheel(node);
    tabsFade.ref(node);
  }, [tabsWheel, tabsFade.ref]);
  const panelRef = useCallback((node: HTMLElement | null) => {
    panelWheel(node);
    panelFade.ref(node);
  }, [panelWheel, panelFade.ref]);
  const [expanded, setExpanded] = useState(false);
  const dragStart = useRef<number | null>(null);
  const dragged = useRef(false);
  useEffect(() => {
    if (expandRequest > 0) setExpanded(true);
  }, [expandRequest]);

  const metrics = TRAY[variant];
  const sheet = variant === 'sheet';
  const side = variant === 'side';
  const touch = sheet || side;
  const ruleColor = tabs.find((tab) => tab.id === active)?.tint?.accent;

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
      className={side ? 'relative flex h-full min-h-0 flex-col' : 'relative'}
      style={{
        background: 'var(--book-grain), var(--book-tray)',
        color: 'var(--book-ink)',
        borderLeft: side ? `3px solid ${ruleColor ?? 'var(--book-linen)'}` : undefined,
        boxShadow: side ? '-10px 0 24px -14px rgb(40 30 10/.4)' : sheet ? '0 0 0 1px var(--book-desk-line), 0 -12px 28px -12px rgb(40 30 10/.4)' : '0 -1px 0 var(--book-desk-line), 0 -10px 24px -14px rgb(40 30 10/.3)',
        borderRadius: sheet ? `${TRAY.sheet.radius}px ${TRAY.sheet.radius}px 0 0` : undefined,
        paddingBottom: sheet ? 'var(--safe-bottom)' : undefined,
      }}
    >
      {ruleColor && !side && (
        <span
          aria-hidden="true"
          data-testid="tray-rule"
          className="pointer-events-none absolute inset-x-0 top-0 h-[3px]"
          style={{ background: ruleColor, borderRadius: sheet ? `${TRAY.sheet.radius}px ${TRAY.sheet.radius}px 0 0` : undefined }}
        />
      )}
      {variant === 'desk' && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0"
          style={{ top: -TRAY.desk.lipPx, height: TRAY.desk.lipPx, background: 'var(--book-weave), var(--book-linen)', boxShadow: '0 -1px 0 var(--book-linen-edge)' }}
        />
      )}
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
        className={`flex [scrollbar-width:thin] ${side ? 'min-h-0 flex-1 flex-wrap content-start overflow-y-auto overflow-x-hidden' : sheet && expanded ? 'flex-wrap content-start overflow-y-auto overflow-x-hidden' : 'overflow-x-auto overflow-y-hidden'}`}
        style={{ ...panelFade.style, padding: metrics.rowPad, gap: metrics.rowGap, maxHeight: sheet && expanded ? TRAY.sheet.fullMaxHeight : undefined, minHeight: side ? undefined : sheet ? TRAY.panelMinPx.sheet : TRAY.panelMinPx.desk }}
      >
        {children({ touch, wrap: side || (sheet && expanded) })}
      </div>
    </div>
  );
}
