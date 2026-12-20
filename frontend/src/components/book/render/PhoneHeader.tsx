import type { ReactNode } from 'react';
import { DESK_BAR_H } from '../config/shell';
import { DoneButton, ModeSwitch, UndoRedoButtons } from '../edit/DesignControls';
import type { BookHistoryApi } from '../state/useBook';

/** Beside a 32 px control, the 6 px its 44 px target reaches past it; two neighbours then sit 12 px apart. */
const SLOT = 'mx-1.5 inline-flex shrink-0';
/** The last control gives back 2 px of its margin: at 320 px the German design bar would otherwise reach 2 px past the screen. */
const END_SLOT = 'ml-1.5 mr-1 inline-flex shrink-0';
/** The logo is a 44 px target; under 360 px there is no room for it and the menu has the same destination. */
const LOGO_SLOT = 'mx-1.5 hidden shrink-0 min-[360px]:inline-flex';

interface BarProps {
  saving?: boolean;
  children: ReactNode;
}

function PhoneBar({ saving = false, children }: BarProps) {
  return (
    <header
      data-testid="phone-header"
      className="relative flex shrink-0 items-center px-0.5 text-[var(--book-desk-ink)] min-[360px]:px-2"
      style={{ height: `calc(${DESK_BAR_H}px + var(--safe-top))`, paddingTop: 'var(--safe-top)' }}
    >
      {children}
      {saving && <span data-testid="phone-saving" aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 animate-pulse bg-[var(--book-brass)] motion-reduce:animate-none" />}
    </header>
  );
}

interface Props {
  design: boolean;
  onDesign(on: boolean): void;
  history: BookHistoryApi;
  logo?: ReactNode;
  /** The page counter that opens the page sheet. */
  counter?: ReactNode;
  /** Add to today, while reading. */
  quickAdd?: ReactNode;
  /** The `…` that opens the menu sheet. */
  menu?: ReactNode;
  /** A save is running: a thin brass line under the bar says so. */
  saving?: boolean;
}

/** The phone's one top bar: the mark and the Read/Design switch, then what the mode needs. */
export function PhoneHeader({ design, onDesign, history, logo, counter, quickAdd, menu, saving }: Props) {
  return (
    <PhoneBar saving={saving}>
      {logo && <span className={LOGO_SLOT}>{logo}</span>}
      <ModeSwitch design={design} onChange={onDesign} touch />
      <div className="min-w-0 flex-1" />
      {design ? (
        <>
          <span className={SLOT}>
            <UndoRedoButtons history={history} touch />
          </span>
          {counter}
          {menu && <span className={SLOT}>{menu}</span>}
          <span className={END_SLOT}>
            <DoneButton onDone={() => onDesign(false)} iconOnly touch />
          </span>
        </>
      ) : (
        <>
          {quickAdd && <span className={SLOT}>{quickAdd}</span>}
          {counter}
          {menu && <span className={SLOT}>{menu}</span>}
        </>
      )}
    </PhoneBar>
  );
}

interface ViewerProps {
  logo?: ReactNode;
  counter?: ReactNode;
  /** The app's own control, before settings. */
  end?: ReactNode;
  settings?: ReactNode;
}

/** The bar for someone who cannot edit: no switch, no Add. */
export function PhoneViewerHeader({ logo, counter, end, settings }: ViewerProps) {
  return (
    <PhoneBar>
      {logo && <span className={SLOT}>{logo}</span>}
      <div className="min-w-0 flex-1" />
      {end}
      {counter}
      {settings && <span className={SLOT}>{settings}</span>}
    </PhoneBar>
  );
}
