import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { copyToClipboard } from './clipboard';

let copied: string | null;
let stopTrap: (() => void) | null = null;

function trapFocus(root: HTMLElement, home: HTMLElement) {
  const pull = (event: FocusEvent) => {
    if (!root.contains(event.target as Node)) home.focus();
  };
  document.addEventListener('focusin', pull);
  stopTrap = () => document.removeEventListener('focusin', pull);
}

beforeEach(() => {
  copied = null;
  Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
  Object.defineProperty(document, 'execCommand', {
    configurable: true,
    value: vi.fn(() => {
      const field = document.activeElement;
      if (field instanceof HTMLTextAreaElement) copied = field.value.slice(field.selectionStart, field.selectionEnd);
      return true;
    }),
  });
});

afterEach(() => {
  stopTrap?.();
  stopTrap = null;
  document.body.innerHTML = '';
  Reflect.deleteProperty(document, 'execCommand');
  Reflect.deleteProperty(navigator, 'clipboard');
});

describe('copyToClipboard without the Clipboard API', () => {
  it('copies from a page and gives the focus back', async () => {
    document.body.innerHTML = '<button>Copy</button>';
    const button = document.querySelector('button')!;
    button.focus();
    expect(await copyToClipboard('link')).toBe(true);
    expect(copied).toBe('link');
    expect(document.activeElement).toBe(button);
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('copies from inside a dialog that keeps the focus', async () => {
    document.body.innerHTML = '<div role="dialog"><button>Copy</button></div>';
    const button = document.querySelector('button')!;
    trapFocus(document.querySelector<HTMLElement>('[role="dialog"]')!, button);
    button.focus();
    expect(await copyToClipboard('link')).toBe(true);
    expect(copied).toBe('link');
    expect(document.activeElement).toBe(button);
  });

  it('reports a failure when the focus is taken away', async () => {
    document.body.innerHTML = '<section><button>Copy</button></section>';
    const button = document.querySelector('button')!;
    trapFocus(document.querySelector<HTMLElement>('section')!, button);
    button.focus();
    expect(await copyToClipboard('link')).toBe(false);
    expect(copied).toBeNull();
    expect(document.querySelector('textarea')).toBeNull();
  });
});
