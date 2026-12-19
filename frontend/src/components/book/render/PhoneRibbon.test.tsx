import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RIBBON, STRIP_GAP } from '../config/shell';
import { PhoneRibbon } from './PhoneRibbon';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, values?: { date?: string }) => `${key}:${values?.date ?? ''}` }),
}));

describe('PhoneRibbon', () => {
  it('the foot tail is a focusable 44 px button named after the date that jumps to today', () => {
    const onOpen = vi.fn();
    render(<PhoneRibbon date="Mon, Jun 15" latest={false} onOpen={onOpen} />);
    const tail = screen.getByTestId('today-ribbon');
    expect(tail.tagName).toBe('BUTTON');
    expect(tail).toHaveAccessibleName('book.ribbon.goToToday:Mon, Jun 15');
    expect(tail.style.width).toBe(`${RIBBON.phone.hit}px`);
    expect(tail.style.height).toBe(`${RIBBON.phone.hit}px`);
    expect(tail.style.cursor).toBe('pointer');
    expect(tail.style.top).toBe('0px');
    fireEvent.click(tail);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('the tail hangs below the page foot and ends one strip gap above the strip', () => {
    expect(RIBBON.phone.tailBelow + STRIP_GAP).toBe(RIBBON.phone.hit);
  });

  it('names the latest day when the book has no page for today', () => {
    render(<PhoneRibbon date="Mon, Jun 15" latest onOpen={() => {}} />);
    expect(screen.getByTestId('today-ribbon')).toHaveAccessibleName('book.ribbon.goToLatest:Mon, Jun 15');
  });

  it('the head tab is a picture only: it takes no taps and is hidden from assistive tech', () => {
    render(<PhoneRibbon date="x" latest={false} onOpen={() => {}} />);
    const head = screen.getByTestId('today-ribbon-head');
    expect(head).toHaveAttribute('aria-hidden', 'true');
    expect(head.className).toContain('pointer-events-none');
  });

  it('a swipe that starts on the tail may still turn the page', () => {
    render(<PhoneRibbon date="x" latest={false} onOpen={() => {}} />);
    expect(screen.getByTestId('today-ribbon')).toHaveAttribute('data-turn-through', 'true');
  });
});
