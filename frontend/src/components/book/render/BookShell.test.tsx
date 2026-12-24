import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LANDSCAPE_PHONE } from '../config/shell';
import { BookShell } from './BookShell';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

const base = {
  mode: 'spread' as const,
  left: <div />,
  right: <div />,
  stack: { left: 0, right: 0 },
  pageLabel: '',
  canPrev: false,
  canNext: false,
  onPrev: () => {},
  onNext: () => {},
  closed: false,
  fixtures: null,
  tray: <div data-testid="tray" />,
};

describe('BookShell tray placement', () => {
  it('keeps the tray under the book by default', () => {
    render(<BookShell {...base} />);
    expect(screen.queryByTestId('tray-dock')).toBeNull();
    expect(screen.getByTestId('book').contains(screen.getByTestId('tray'))).toBe(true);
  });

  it('docks the tray beside the book as a sheet of the landscape width when a phone is held sideways', () => {
    render(<BookShell {...base} landscapePhone />);
    const dock = screen.getByTestId('tray-dock');
    expect(dock.style.width).toBe(`${LANDSCAPE_PHONE.trayW}px`);
    expect(dock.contains(screen.getByTestId('tray'))).toBe(true);
    expect(screen.getByTestId('book').contains(dock)).toBe(false);
    expect(screen.getByTestId('book').parentElement).toBe(dock.parentElement);
  });

  it('a landscape phone with no tray (reading) shows the plain book', () => {
    render(<BookShell {...base} tray={undefined} landscapePhone />);
    expect(screen.queryByTestId('tray-dock')).toBeNull();
  });
});
