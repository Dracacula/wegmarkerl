import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { expect, vi } from 'vitest';
import { ToastProvider } from '@/components/ui';
import type { JournalChapterDto, JournalResponseDto, JournalTripDto } from '@/lib/types';
import type { JournalDocumentV2, JournalPageDocV2 } from './domain/chapterDocument';
import { JournalBook, type JournalBookProps } from './JournalBook';
import { headerHost } from './render/headerHost.testutil';

export function stubViewport({ desktop = true, wide = false, reducedMotion = false } = {}) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches:
      (desktop && query.includes('min-width: 1024px')) ||
      (wide && query.includes('min-width: 1280px')) ||
      (reducedMotion && query.includes('prefers-reduced-motion')),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

export function renderJournalBook({ initialTripId, renderHeader = headerHost }: Partial<Pick<JournalBookProps, 'initialTripId' | 'renderHeader'>> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([
    { path: '*', element: <JournalBook initialTripId={initialTripId} onNavigateToAtlas={vi.fn()} renderHeader={renderHeader} /> },
  ]);
  const view = render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>
  );
  return { ...view, client };
}

export async function enterDesign() {
  fireEvent.click(screen.getByTestId('design-toggle'));
  await waitFor(() => expect(screen.getAllByTestId('book-page')[0]).toHaveAttribute('data-mode', 'design'));
}

export async function enterDesignOnCover() {
  fireEvent.click(screen.getByTestId('design-toggle'));
  await waitFor(() => expect(screen.getByTestId('design-toggle')).toHaveAttribute('aria-checked', 'true'));
}

type ChapterDocument = Partial<JournalDocumentV2> & Pick<JournalDocumentV2, 'pages'>;

export function chapterDto(tripId: string, document: ChapterDocument, overrides: Partial<JournalChapterDto> = {}): JournalChapterDto {
  const doc: JournalDocumentV2 = { version: 2, fillMode: 'autopilot', generatedDayKeys: [], removedDayKeys: [], ...document };
  return {
    id: 'ch',
    tripId,
    isShared: false,
    ownerUserId: null,
    schemaVersion: 2,
    documentJson: JSON.stringify(doc),
    revision: 1,
    canEdit: true,
    updatedByUserId: null,
    updatedByDisplayName: null,
    createdAt: '',
    updatedAt: '',
    ...overrides,
  };
}

export function journalTrip(overrides: Partial<JournalTripDto> & Pick<JournalTripDto, 'tripId'>): JournalTripDto {
  return {
    title: 'Trip A',
    startDate: '2026-06-14',
    endDate: null,
    countries: [],
    stops: [],
    note: '',
    imageAttachmentIds: [],
    images: [],
    canUploadPhotos: true,
    days: [],
    ...overrides,
  } as JournalTripDto;
}

export function datedTrip(tripId: string, title: string, days: Array<[string, string]>, pages: JournalPageDocV2[]): JournalTripDto {
  return journalTrip({
    tripId,
    title,
    startDate: days[0][1],
    days: days.map(([dayId, date], i) => ({ dayId, dayNumber: i + 1, kind: 'Day', date, title: `Day ${i + 1}`, isUpcoming: false })),
    activeChapter: chapterDto(tripId, { pages }, { id: `ch-${tripId}` }),
  });
}

export function journalResponse(trips: JournalTripDto[], today: string): JournalResponseDto {
  return { trips, scratchedCount: 0, underFoilCount: 0, today };
}
