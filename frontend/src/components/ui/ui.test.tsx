import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Dialog,
  Switch,
  buttonClass,
} from '@/components/ui';

const classesOf = (el: Element) => el.className.split(/\s+/);

describe('buttonClass / Button', () => {
  it('lets caller display utilities replace the default inline-flex', () => {
    const classes = buttonClass('secondary', 'md', 'hidden sm:inline-flex').split(/\s+/);
    expect(classes).toContain('hidden');
    expect(classes).toContain('sm:inline-flex');
    expect(classes).not.toContain('inline-flex');
  });

  it('keeps the default inline-flex when the caller does not override display', () => {
    expect(buttonClass('primary', 'sm', 'shrink-0').split(/\s+/)).toEqual(
      expect.arrayContaining(['inline-flex', 'shrink-0'])
    );
  });

  it('renders a type="button" by default and disables + marks busy while loading', () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Save
      </Button>
    );
    const btn = screen.getByRole('button', { name: 'Save' });
    expect(btn).toHaveAttribute('type', 'button');
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('asChild renders the child element with button styling instead of a <button>', () => {
    render(
      <Button asChild variant="primary" className="w-full">
        <a href="/trips">Open trips</a>
      </Button>
    );
    const link = screen.getByRole('link', { name: 'Open trips' });
    expect(link.tagName).toBe('A');
    expect(link).toHaveAttribute('href', '/trips');
    expect(link).not.toHaveAttribute('type');
    expect(link).not.toHaveAttribute('aria-busy');
    expect(classesOf(link)).toEqual(expect.arrayContaining(['inline-flex', 'w-full']));
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('Badge', () => {
  it('applies the tone variant and merges caller classes', () => {
    render(
      <Badge tone="danger" className="ms-2">
        Offline
      </Badge>
    );
    const badge = screen.getByText('Offline');
    expect(badge.className).toContain('--danger');
    expect(classesOf(badge)).toContain('ms-2');
  });
});

describe('Dialog', () => {
  it('uses the size class by default and maxWidthClass replaces it', () => {
    const { rerender } = render(
      <Dialog open onOpenChange={() => {}} title="Edit stop" size="sm">
        body
      </Dialog>
    );
    let dialog = screen.getByRole('dialog', { name: 'Edit stop' });
    expect(classesOf(dialog)).toContain('sm:max-w-[440px]');

    rerender(
      <Dialog open onOpenChange={() => {}} title="Edit stop" size="sm" maxWidthClass="sm:max-w-3xl">
        body
      </Dialog>
    );
    dialog = screen.getByRole('dialog', { name: 'Edit stop' });
    expect(classesOf(dialog)).toContain('sm:max-w-3xl');
    expect(classesOf(dialog)).not.toContain('sm:max-w-[440px]');
  });

  it('links the description and closes through the labelled close button', () => {
    const onOpenChange = vi.fn();
    render(
      <Dialog open onOpenChange={onOpenChange} title="Delete trip" description="Cannot be undone">
        body
      </Dialog>
    );
    const dialog = screen.getByRole('dialog', { name: 'Delete trip' });
    expect(dialog).toHaveAccessibleDescription('Cannot be undone');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('renders nothing when closed', () => {
    render(
      <Dialog open={false} onOpenChange={() => {}} title="Hidden">
        body
      </Dialog>
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('Switch', () => {
  it('labelled switch is reachable by its label and reports the toggled state', () => {
    const onCheckedChange = vi.fn();
    render(
      <Switch
        id="units"
        label="Use miles"
        hint="Distances"
        checked={false}
        onCheckedChange={onCheckedChange}
      />
    );
    const sw = screen.getByRole('switch', { name: /Use miles/ });
    expect(sw).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(sw);
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });

  it('disabled switch does not toggle', () => {
    const onCheckedChange = vi.fn();
    render(<Switch aria-label="Offline" checked disabled onCheckedChange={onCheckedChange} />);
    const sw = screen.getByRole('switch', { name: 'Offline' });
    expect(sw).toBeDisabled();
    fireEvent.click(sw);
    expect(onCheckedChange).not.toHaveBeenCalled();
  });
});

describe('Checkbox', () => {
  it('passes the new boolean to onChange and is labelled by its label', () => {
    const onChange = vi.fn();
    render(<Checkbox label="Show weather" checked={false} onChange={onChange} />);
    const box = screen.getByRole('checkbox', { name: 'Show weather' });
    expect(box).not.toBeChecked();
    fireEvent.click(box);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('checked checkbox reports false when unticked', () => {
    const onChange = vi.fn();
    render(<Checkbox label="Show weather" checked onChange={onChange} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show weather' }));
    expect(onChange).toHaveBeenCalledWith(false);
  });
});

describe('Alert', () => {
  it('announces title, description and action with the tone styling', () => {
    render(
      <Alert
        tone="warning"
        title="Sync failed"
        description="Retry later"
        action={<button type="button">Retry</button>}
      />
    );
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Sync failed');
    expect(alert).toHaveTextContent('Retry later');
    expect(alert.className).toContain('--warning-ink');
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('defaults to the danger tone', () => {
    render(<Alert title="Error" />);
    expect(screen.getByRole('alert').className).toContain('--danger-ink');
  });
});
