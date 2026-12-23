import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { setAppLocale } from '@/i18n';
import { PhoneMenu } from './PhoneMenu';

beforeAll(() => setAppLocale('en'));

function setup(props: Partial<React.ComponentProps<typeof PhoneMenu>> = {}) {
  const onOpen = vi.fn();
  render(
    <MemoryRouter>
      <PhoneMenu
        save="saved"
        design
        failures={<p data-testid="failures">Your changes could not be saved.</p>}
        chapter={{ share: true, settings: true, tripHref: '/trips/t1', onOpen }}
        settings={(trigger) => <span data-testid="app-settings-host">{trigger}</span>}
        {...props}
      />
    </MemoryRouter>
  );
  return { onOpen };
}

const open = () => fireEvent.click(screen.getByTestId('phone-menu'));
const sheet = () => within(screen.getByRole('dialog'));

describe('PhoneMenu', () => {
  it('opens a bottom sheet with the rows in order: status, Share, Chapter settings, Open trip, Atlas, Trips, Settings', () => {
    setup();
    open();
    const ids = [...screen.getByRole('dialog').querySelectorAll('[data-testid^="phone-menu-"]')].map((node) => node.getAttribute('data-testid'));
    expect(ids).toEqual(['phone-menu-save', 'phone-menu-share', 'phone-menu-chapter-settings', 'phone-menu-open-trip', 'phone-menu-atlas', 'phone-menu-journal', 'phone-menu-settings']);
    expect(screen.getByRole('dialog').getAttribute('data-testid')).toBe('phone-menu-sheet');
    expect(screen.getByRole('dialog').className).toContain('overscroll-contain');
  });

  it.each([true, false])('the status row says Saving… while a save runs (designing: %s)', (design) => {
    setup({ design, save: 'saving' });
    open();
    expect(sheet().getByTestId('phone-menu-save')).toHaveTextContent('Saving…');
  });

  it('in Read mode the status row shows only while saving; saved leaves it out', () => {
    setup({ design: false });
    open();
    expect(sheet().queryByTestId('phone-menu-save')).toBeNull();
  });

  it('in Read mode a failed save shows the notice and the red dot', () => {
    setup({ design: false, save: 'failing' });
    expect(screen.getByTestId('phone-menu-dot')).toBeInTheDocument();
    open();
    expect(within(sheet().getByTestId('phone-menu-save')).getByTestId('failures')).toBeInTheDocument();
  });

  it('Today comes first, names the day, opens its page and closes the sheet, on the cover too', async () => {
    const today = { label: 'Today: Day 3', onOpen: vi.fn() };
    setup({ design: false, today, chapter: undefined });
    open();
    const row = sheet().getByRole('button', { name: 'Today: Day 3' });
    expect(screen.getByRole('dialog').querySelector('[data-testid^="phone-menu-"]')).toBe(row);
    fireEvent.click(row);
    expect(today.onOpen).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('leaves out Today when no trip has a page for it', () => {
    setup();
    open();
    expect(sheet().queryByTestId('phone-menu-today')).toBeNull();
  });

  it('Open trip links to the trip and closes the sheet', async () => {
    setup();
    open();
    const link = sheet().getByTestId('phone-menu-open-trip');
    expect(link).toHaveAttribute('href', '/trips/t1');
    expect(link).toHaveTextContent('Open trip');
    fireEvent.click(link);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('leaves out Open trip when the chapter offers no trip link', () => {
    setup({ chapter: { share: true, settings: false, onOpen: vi.fn() } });
    open();
    expect(sheet().queryByTestId('phone-menu-open-trip')).toBeNull();
  });

  it('Share closes the sheet and asks to open the share surface', async () => {
    const { onOpen } = setup();
    open();
    fireEvent.click(sheet().getByTestId('phone-menu-share'));
    expect(onOpen).toHaveBeenCalledWith('share', screen.getByTestId('phone-menu'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('Chapter settings asks to open the settings surface', () => {
    const { onOpen } = setup();
    open();
    fireEvent.click(sheet().getByTestId('phone-menu-chapter-settings'));
    expect(onOpen).toHaveBeenCalledWith('settings', screen.getByTestId('phone-menu'));
  });

  it('leaves out Share and Chapter settings when the chapter offers neither, and on the cover', () => {
    setup({ chapter: undefined });
    open();
    expect(sheet().queryByTestId('phone-menu-share')).toBeNull();
    expect(sheet().queryByTestId('phone-menu-chapter-settings')).toBeNull();
    expect(sheet().getByTestId('phone-menu-atlas')).toHaveAttribute('href', '/atlas');
    expect(sheet().getByTestId('phone-menu-journal')).toHaveAttribute('href', '/');
    expect(sheet().getByTestId('phone-menu-journal')).toHaveTextContent('Trips');
  });

  it('a role without Share gets Chapter settings only', () => {
    setup({ chapter: { share: false, settings: true, onOpen: vi.fn() } });
    open();
    expect(sheet().queryByTestId('phone-menu-share')).toBeNull();
    expect(sheet().getByTestId('phone-menu-chapter-settings')).toBeInTheDocument();
  });

  it('puts the app settings behind a row that is the settings menu trigger', () => {
    setup();
    open();
    expect(within(sheet().getByTestId('app-settings-host')).getByTestId('phone-menu-settings')).toHaveTextContent('Settings');
  });

  it('Escape closes the sheet and focus returns to the menu button', async () => {
    setup();
    const button = screen.getByTestId('phone-menu');
    button.focus();
    open();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(button).toHaveFocus();
  });
});

describe('PhoneMenu button', () => {
  it('is named Menu, with no dot, while saves go through', () => {
    setup();
    expect(screen.getByTestId('phone-menu')).toHaveAccessibleName('Menu');
    expect(screen.queryByTestId('phone-menu-dot')).toBeNull();
  });

  it('shows a red dot and says so in its name when a save failed', () => {
    setup({ save: 'failing' });
    expect(screen.getByTestId('phone-menu-dot')).toBeInTheDocument();
    expect(screen.getByTestId('phone-menu')).toHaveAccessibleName('Menu, save failed');
  });
});
