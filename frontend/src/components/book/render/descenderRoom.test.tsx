import { beforeAll, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import type { JournalTripDto } from '@/lib/types';
import { defaultBookDocument } from '../domain/bookDocument';
import type { JournalPageDocV2 } from '../domain/chapterDocument';
import { CoverFace } from './CoverFace';
import { PageHeader } from './PageChrome';

beforeAll(() => setAppLocale('en'));

const trip = {
  tripId: 't1',
  title: 'Paging through Galway',
  startDate: '2024-05-10',
  endDate: '2024-05-11',
  countries: [{ code: 'DE' }],
  stops: [],
  images: [],
  days: [{ dayId: 'd1', dayNumber: 1, kind: 'Day', date: '2024-05-10', title: 'Lagos & Ponta da Piedade' }],
} as unknown as JournalTripDto;
const page = (kind: 'day' | 'opener') => ({ id: 'p', kind, dayId: 'd1', dayNumber: 1, arrangedBy: 'auto', elements: [] }) as unknown as JournalPageDocV2;

/** The box that cuts a title grows under its last line and takes the same amount back, so g, j and y stay whole and nothing moves. */
function expectRoom(el: HTMLElement) {
  expect(parseFloat(el.style.paddingBottom)).toBeGreaterThan(0);
  expect(el.style.marginBottom).toBe(`-${el.style.paddingBottom}`);
}

describe('titles that cut long text keep the descenders of their last line', () => {
  it('on the cover', () => {
    render(<CoverFace book={defaultBookDocument()} displayName="Lena" />);
    expectRoom(screen.getByTestId('book-cover-title'));
  });

  it('on a day page, with its date', () => {
    render(<PageHeader page={page('day')} trip={trip} locale="en" upcoming={false} />);
    expectRoom(screen.getByTestId('book-page-title'));
    expectRoom(screen.getByText(/May/));
  });

  it('on a chapter opener, with its countries', () => {
    render(<PageHeader page={page('opener')} trip={trip} locale="en" upcoming={false} />);
    expectRoom(screen.getByTestId('book-opener-title'));
    expectRoom(screen.getByText('Germany'));
  });
});
