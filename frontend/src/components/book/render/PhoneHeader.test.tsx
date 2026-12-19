import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import type { BookHistoryApi } from '../state/useBook';
import { PhoneHeader } from './PhoneHeader';

beforeAll(() => setAppLocale('en'));

const history = (overrides: Partial<BookHistoryApi> = {}) => ({ canUndo: true, canRedo: false, undo: vi.fn(), redo: vi.fn(), ...overrides }) as BookHistoryApi;

function setup(overrides: Partial<React.ComponentProps<typeof PhoneHeader>> = {}) {
  const onDesign = vi.fn();
  const props = {
    title: 'Trip A',
    subtitle: 'Day 1 of 2',
    design: true,
    onBack: vi.fn(),
    onDesign,
    history: history(),
    status: <span data-testid="save-status" role="status" />,
    designAction: <button type="button" data-testid="share-open" aria-label="Share" />,
    ...overrides,
  };
  render(<PhoneHeader {...props} />);
  return { onDesign, props };
}

describe('PhoneHeader while designing', () => {
  it('is one bar: switch, save status, undo, redo, share and Done, with no title', () => {
    setup();
    const bar = within(screen.getByTestId('phone-header'));
    const order = [...screen.getByTestId('phone-header').querySelectorAll('[data-testid="read-toggle"], [data-testid="design-toggle"], [data-testid="save-status"], [data-testid="design-undo"], [data-testid="design-redo"], [data-testid="share-open"], [data-testid="design-done"]')].map((node) => node.getAttribute('data-testid'));
    expect(order).toEqual(['read-toggle', 'design-toggle', 'save-status', 'design-undo', 'design-redo', 'share-open', 'design-done']);
    expect(bar.queryByText('Trip A')).toBeNull();
    expect(bar.queryByText('Day 1 of 2')).toBeNull();
    expect(bar.getByRole('radio', { name: /design/i })).toBeChecked();
  });

  it('Done is an icon-only green check named Done', () => {
    const { onDesign } = setup();
    const done = screen.getByTestId('design-done');
    expect(done).toHaveAccessibleName('Done');
    expect(done).not.toHaveTextContent('Done');
    expect(done.style.background).toContain('--book-green');
    fireEvent.click(done);
    expect(onDesign).toHaveBeenCalledWith(false);
  });

  it('the switch returns to reading like Done', () => {
    const { onDesign } = setup();
    fireEvent.click(screen.getByTestId('read-toggle'));
    expect(onDesign).toHaveBeenCalledWith(false);
  });

  it('undo and redo follow the history and redo is disabled with nothing to redo', () => {
    const api = history();
    setup({ history: api });
    fireEvent.click(screen.getByTestId('design-undo'));
    expect(api.undo).toHaveBeenCalledOnce();
    expect(screen.getByTestId('design-redo')).toBeDisabled();
  });

  it('leaves out the share control when the chapter offers none', () => {
    setup({ designAction: undefined });
    expect(screen.queryByTestId('share-open')).toBeNull();
    expect(screen.getByTestId('design-done')).toBeInTheDocument();
  });
});

describe('PhoneHeader while reading', () => {
  it('keeps the back arrow, the title and the Design button', () => {
    const { props } = setup({ design: false });
    expect(screen.getByText('Trip A')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(props.onBack).toHaveBeenCalledOnce();
    expect(screen.getByTestId('design-toggle')).toBeInTheDocument();
    expect(screen.queryByTestId('design-done')).toBeNull();
  });
});
