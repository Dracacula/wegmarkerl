import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import en from '@/i18n/en.json';
import de from '@/i18n/de.json';
import { TRAY } from '../config/tray';
import { ELEMENT_TINTS } from '../config/elementTint';
import type { OptionGroup } from '../config/itemOptions';
import type { JournalElement, JournalElementType } from '../domain/chapterTypes';
import { ElementOptions } from './ElementOptions';
import { TRAY_TYPE_ICONS } from './trayIcons';

const types = Object.keys(TRAY_TYPE_ICONS) as JournalElementType[];
const note = { id: 'n', type: 'note', variant: 'lined', x: 0, y: 0, w: 10, h: 10, rotation: 0, zIndex: 1 } as unknown as JournalElement;
const group = (extra: Partial<OptionGroup>): OptionGroup => ({
  field: 'variant',
  titleKey: 'book.design.group.design',
  choices: [{ id: 'lined', labelKey: 'book.elements.noteStyle.lined' }, { id: 'mystery', labelKey: 'book.elements.noteStyle.grid' }],
  fallback: () => 'lined',
  ...extra,
});

describe('ElementOptions', () => {
  setAppLocale('en');

  it('a design choice without a picture falls back to an icon tile and stays usable', () => {
    const onOption = vi.fn();
    render(<ElementOptions element={note} groups={[group({})]} tint={ELEMENT_TINTS.note} onOption={onOption} />);
    const tile = screen.getByTestId('option-variant-mystery');
    expect(tile).toHaveAttribute('data-presentation', 'tile');
    expect(tile.querySelector('[data-preview="fallback"]')).not.toBeNull();
    expect(screen.getByTestId('option-variant-lined').querySelector('[data-preview="fallback"]')).toBeNull();
    fireEvent.click(tile);
    expect(onOption).toHaveBeenCalledWith('variant', 'mystery');
  });

  it('marks the current choice with aria-pressed', () => {
    render(<ElementOptions element={note} groups={[group({})]} tint={ELEMENT_TINTS.note} onOption={vi.fn()} />);
    expect(screen.getByTestId('option-variant-lined')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('option-variant-mystery')).toHaveAttribute('aria-pressed', 'false');
  });

  describe('option groups after the tiles', () => {
    const swatches = group({ field: 'ink', titleKey: 'book.design.group.design', choices: [{ id: 'a', labelKey: 'book.elements.noteStyle.lined', swatch: '#123' }, { id: 'b', labelKey: 'book.elements.noteStyle.grid', swatch: '#456' }] });
    const groups = [group({}), swatches];

    it('on a fine pointer lie in one row that never wraps, with no divider', () => {
      render(<ElementOptions element={note} groups={groups} tint={ELEMENT_TINTS.note} onOption={vi.fn()} />);
      expect(screen.queryByTestId('option-separator')).toBeNull();
      expect(screen.getByTestId('option-ink-a').parentElement!.className).not.toContain('flex-wrap');
      expect(screen.getByTestId('option-row').className).not.toContain('flex-wrap');
    });

    it('give style tiles and swatches the same captioned box, so they line up', () => {
      render(<ElementOptions element={note} groups={groups} tint={ELEMENT_TINTS.note} onOption={vi.fn()} />);
      for (const id of ['option-variant-lined', 'option-ink-a']) {
        const box = screen.getByTestId(id).parentElement!;
        expect(box.style.minHeight).toBe(`${TRAY.option.tileH}px`);
        expect(box.parentElement).toHaveAttribute('role', 'group');
      }
    });

    it('name the current choice beside their caption', () => {
      render(<ElementOptions element={{ ...note, ink: 'b' } as unknown as JournalElement} groups={groups} tint={ELEMENT_TINTS.note} onOption={vi.fn()} />);
      const caption = screen.getByTestId('option-ink-a').closest('[role="group"]')!;
      expect(caption).toHaveTextContent(en.book.elements.noteStyle.grid);
      expect(caption).not.toHaveTextContent(en.book.elements.noteStyle.lined);
    });

    it('are divided from the tiles on touch', () => {
      render(<ElementOptions element={note} groups={groups} tint={ELEMENT_TINTS.note} onOption={vi.fn()} touch />);
      expect(screen.getByTestId('option-separator')).toBeInTheDocument();
    });
  });

  it('every element type has a tab label in both languages and a tint', () => {
    for (const type of types) {
      expect((en.book.tray.elementTab as Record<string, string>)[type], `en ${type}`).toBeTruthy();
      expect((de.book.tray.elementTab as Record<string, string>)[type], `de ${type}`).toBeTruthy();
      expect(ELEMENT_TINTS[type], type).toBeDefined();
    }
  });

  it('trip elements are green, stamps navy and the rest brass', () => {
    expect(ELEMENT_TINTS.map.accent).toBe('var(--book-green)');
    expect(ELEMENT_TINTS.stamp.accent).toBe('var(--book-navy)');
    expect(ELEMENT_TINTS.note.accent).toBe('var(--book-brass)');
    expect(ELEMENT_TINTS.sticker.accent).toBe('var(--book-brass)');
  });
});
