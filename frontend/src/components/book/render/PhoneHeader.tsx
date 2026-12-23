import type { ReactNode } from 'react';
import { DESK_BAR_H } from '../config/shell';
import { ModeSwitch, UndoRedoButtons } from '../controls/DesignControls';
import type { BookHistoryApi } from '../state/useBook';

/** The 2 px margin keeps neighbouring 44 px targets from overlapping. */
const SLOT = 'mx-0.5 inline-flex shrink-0';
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
  counter?: ReactNode;
  quickAdd?: ReactNode;
  menu?: ReactNode;
  saving?: boolean;
}

export function PhoneHeader({ design, onDesign, history, logo, counter, quickAdd, menu, saving }: Props) {
  return (
    <PhoneBar saving={saving}>
      {logo && <span className={LOGO_SLOT}>{logo}</span>}
      <span className="ml-1 inline-flex shrink-0">
        <ModeSwitch design={design} onChange={onDesign} touch />
      </span>
      <div className="min-w-0 flex-1" />
      {design ? (
        <>
          <span className={SLOT}>
            <UndoRedoButtons history={history} touch />
          </span>
          {counter}
          {menu && <span className={SLOT}>{menu}</span>}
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
  label?: ReactNode;
  counter?: ReactNode;
  end?: ReactNode;
  settings?: ReactNode;
}

export function PhoneViewerHeader({ logo, label, counter, end, settings }: ViewerProps) {
  return (
    <PhoneBar>
      {logo && <span className={SLOT}>{logo}</span>}
      <div className="min-w-0 flex-1 pl-2">{label}</div>
      {end}
      {counter}
      {settings && <span className={SLOT}>{settings}</span>}
    </PhoneBar>
  );
}
