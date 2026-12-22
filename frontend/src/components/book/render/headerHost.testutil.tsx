import type { ReactNode } from 'react';

export function headerHost(chrome: { center?: ReactNode; actions?: ReactNode; design?: boolean }) {
  return (
    <header data-testid="app-header" data-design={String(chrome.design === true)} className="relative">
      <div data-testid="header-center">{chrome.center}</div>
      <div data-testid="header-actions">{chrome.actions}</div>
    </header>
  );
}
