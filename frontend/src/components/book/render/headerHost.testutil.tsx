import type { ReactNode } from 'react';

/** Stands in for the app header the journal page supplies, so tests can reach the book's controls. */
export function headerHost(chrome: { center?: ReactNode; actions?: ReactNode; design?: boolean }) {
  return (
    <header data-testid="app-header" data-design={String(chrome.design === true)} className="relative">
      <div data-testid="header-center">{chrome.center}</div>
      <div data-testid="header-actions">{chrome.actions}</div>
    </header>
  );
}
