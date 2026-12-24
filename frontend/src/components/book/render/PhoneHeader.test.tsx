import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import type { BookHistoryApi } from '../state/useBook';
import { PhoneHeader, PhoneViewerHeader } from './PhoneHeader';

beforeAll(() => setAppLocale('en'));

const history = (overrides: Partial<BookHistoryApi> = {}) => ({ canUndo: true, canRedo: false, undo: vi.fn(), redo: vi.fn(), ...overrides }) as BookHistoryApi;
const stub = (id: string) => <button type="button" data-testid={id} />;

const BAR_ITEMS = '[data-testid="app-logo"], [data-testid="read-toggle"], [data-testid="design-toggle"], [data-testid="quick-add-open"], [data-testid="design-undo"], [data-testid="design-redo"], [data-testid="page-counter"], [data-testid="phone-menu"]';
const order = () => [...screen.getByTestId('phone-header').querySelectorAll(BAR_ITEMS)].map((node) => node.getAttribute('data-testid'));

function setup(overrides: Partial<React.ComponentProps<typeof PhoneHeader>> = {}) {
  const onDesign = vi.fn();
  const props = {
    design: false,
    onDesign,
    history: history(),
    logo: stub('app-logo'),
    counter: stub('page-counter'),
    quickAdd: stub('quick-add-open'),
    menu: stub('phone-menu'),
    ...overrides,
  };
  render(<PhoneHeader {...props} />);
  return { onDesign, props };
}

describe('PhoneHeader while reading', () => {
  it('is one bar: logo, switch, Add to today, counter and menu, with no title and no Done', () => {
    setup();
    expect(screen.getAllByTestId('phone-header')).toHaveLength(1);
    expect(order()).toEqual(['app-logo', 'read-toggle', 'design-toggle', 'quick-add-open', 'page-counter', 'phone-menu']);
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.getByRole('radio', { name: /read/i })).toBeChecked();
  });

  it('the switch enters design mode', () => {
    const { onDesign } = setup();
    fireEvent.click(screen.getByTestId('design-toggle'));
    expect(onDesign).toHaveBeenCalledWith(true);
  });
});

describe('PhoneHeader while designing', () => {
  it('is one bar: logo, switch, undo, redo, counter and menu, with no Done and no Add to today; the Read toggle ends design', () => {
    const { onDesign } = setup({ design: true, quickAdd: undefined });
    expect(order()).toEqual(['app-logo', 'read-toggle', 'design-toggle', 'design-undo', 'design-redo', 'page-counter', 'phone-menu']);
    expect(screen.getByRole('radio', { name: /design/i })).toBeChecked();
    expect(screen.queryByTestId('design-done')).toBeNull();
    fireEvent.click(screen.getByTestId('read-toggle'));
    expect(onDesign).toHaveBeenCalledWith(false);
  });

  it('the switch is icon-only with Read and Design as names and tooltips', () => {
    setup();
    expect(screen.getByTestId('read-toggle')).toHaveAccessibleName('Read');
    expect(screen.getByTestId('read-toggle')).toHaveAttribute('title', 'Read');
    expect(screen.getByTestId('design-toggle')).toHaveAccessibleName('Design');
    expect(screen.getByTestId('design-toggle')).toHaveAttribute('title', 'Design');
  });

  it('undo and redo follow the history and redo is disabled with nothing to redo', () => {
    const api = history();
    setup({ design: true, history: api });
    fireEvent.click(screen.getByTestId('design-undo'));
    expect(api.undo).toHaveBeenCalledOnce();
    expect(screen.getByTestId('design-redo')).toBeDisabled();
  });
});

describe('PhoneHeader save line', () => {
  it('draws a thin brass line under the bar only while saving', () => {
    const view = render(<PhoneHeader design={false} onDesign={vi.fn()} history={history()} saving />);
    expect(within(screen.getByTestId('phone-header')).getByTestId('phone-saving')).toBeInTheDocument();
    view.rerender(<PhoneHeader design={false} onDesign={vi.fn()} history={history()} saving={false} />);
    expect(screen.queryByTestId('phone-saving')).toBeNull();
  });

  it('holds still for reduced motion', () => {
    render(<PhoneHeader design={false} onDesign={vi.fn()} history={history()} saving />);
    expect(screen.getByTestId('phone-saving').className).toContain('motion-reduce:animate-none');
  });
});

describe('PhoneViewerHeader', () => {
  it('is the logo, the counter and settings, with no switch and no Add', () => {
    render(<PhoneViewerHeader logo={stub('app-logo')} counter={stub('page-counter')} settings={stub('app-settings')} />);
    const ids = [...screen.getByTestId('phone-header').querySelectorAll('[data-testid]')].map((node) => node.getAttribute('data-testid'));
    expect(ids).toEqual(['app-logo', 'page-counter', 'app-settings']);
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.queryByTestId('quick-add-open')).toBeNull();
  });
});
