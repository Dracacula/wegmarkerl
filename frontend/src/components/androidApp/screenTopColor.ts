/** An open layer lies over the screen; the bars keep the screen's colour. */
const LAYERS = '[role="dialog"], [role="alertdialog"], [role="menu"]';

function toHex(value: string): string | null {
  const color = value.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color)?.[1];
  if (hex) {
    const full = hex.length === 3 ? [...hex].map((digit) => digit + digit).join('') : hex;
    return `#${full.toUpperCase()}`;
  }
  const channels = /^rgba?\(([^)]+)\)$/.exec(color)?.[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  if (!channels || channels[3] === 0) return null;
  return `#${channels
    .slice(0, 3)
    .map((channel) => channel.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;
}

const token = (name: string) => toHex(getComputedStyle(document.documentElement).getPropertyValue(name));

export function screenTopColor(): string | null {
  if (document.querySelector('[data-app-header]')) return token('--surface');
  if (document.querySelector(LAYERS)) return null;

  let element: Element | null = document.elementFromPoint?.(window.innerWidth / 2, 1) ?? null;
  for (; element; element = element.parentElement) {
    const background = toHex(getComputedStyle(element).backgroundColor);
    if (background) return background;
  }
  return token('--canvas');
}
