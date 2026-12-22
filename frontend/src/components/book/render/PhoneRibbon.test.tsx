import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RIBBON, STRIP_GAP } from '../config/shell';
import { TodayRibbon } from './TodayRibbon';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, values?: { day?: number }) => `${key}:${values?.day ?? ''}` }),
}));

const ribbon = (design: boolean) => <TodayRibbon placement="single" dayNumber={2} design={design} selected={false} turning={false} onSelect={() => {}} onMove={() => {}} />;

describe('PhoneRibbon', () => {
  it('in read mode is a tab and a tail that take no press but let a swipe turn the page', () => {
    render(ribbon(false));
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByTestId('today-ribbon-head')).toHaveTextContent('book.ribbon.today');
    for (const id of ['today-ribbon-head', 'today-ribbon']) expect(screen.getByTestId(id)).toHaveAttribute('data-turn-through', 'true');
    expect(screen.getByTestId('today-ribbon').style.width).toBe(`${RIBBON.w}px`);
    expect(screen.getByTestId('today-ribbon').style.height).toBe(`${RIBBON.phone.tailBelow}px`);
    expect(screen.getByTestId('today-ribbon-label')).toHaveTextContent('book.ribbon.tip.todayDay:2');
  });

  it('while designing both ends are 44 px buttons', () => {
    render(ribbon(true));
    const head = screen.getByTestId('today-ribbon-head');
    const tail = screen.getByTestId('today-ribbon');
    for (const end of [head, tail]) {
      expect(end.tagName).toBe('BUTTON');
      expect(end).toHaveAccessibleName('book.ribbon.tip.todayDay:2');
    }
    expect(head.style.height).toBe(`${RIBBON.phone.hit}px`);
    expect(tail.style.height).toBe(`${RIBBON.phone.hit}px`);
    expect(tail.style.width).toBe(`${RIBBON.phone.hit}px`);
  });

  it('the tail hangs below the page foot and ends one strip gap above the strip', () => {
    expect(RIBBON.phone.tailBelow + STRIP_GAP).toBe(RIBBON.phone.hit);
  });
});
