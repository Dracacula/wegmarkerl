import { beforeAll, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { useMemo, useState } from 'react';
import { setAppLocale } from '@/i18n';
import type { JournalTripDto } from '@/lib/types';
import type { GalleryElement, PhotoElement, PhotoStripElement } from '../../domain/chapterDocument';
import { BookActionsContext, type BookActions } from '../BookActionsContext';
import { FailedImagesProvider } from '../FailedImages';
import { Lightbox, type LightboxState } from '../Lightbox';
import { GalleryView } from './GalleryView';
import { PhotoStripView } from './PhotoStripView';
import { PhotoView } from './PhotoView';

const image = (id: string) => ({ id, label: id.toUpperCase(), dayId: null, dayNumber: null });
const tripWith = (...ids: string[]) => ({ tripId: 't', startDate: '2026-01-01', endDate: '2026-01-03', countries: [], stops: [], days: [], images: ids.map(image) }) as unknown as JournalTripDto;
const box = { x: 0, y: 0, w: 80, h: 40, rotation: 0, zIndex: 1 };
const common = { mode: 'read' as const, today: '2026-12-22' };
const photo = { id: 'p', type: 'photo', attachmentId: 'a', caption: 'Pier', ...box } as unknown as PhotoElement;

function Book({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<LightboxState | null>(null);
  const actions = useMemo<BookActions>(() => ({ openLightbox: (images, index, origin) => setState({ images, index, origin }) }), []);
  return (
    <FailedImagesProvider>
      <BookActionsContext.Provider value={actions}>
        {children}
        <Lightbox state={state} onIndexChange={(index) => setState((cur) => cur && { ...cur, index })} onClose={() => setState(null)} />
      </BookActionsContext.Provider>
    </FailedImagesProvider>
  );
}

const sources = () => [...document.querySelectorAll('img')].map((img) => img.getAttribute('src'));
const dialog = () => within(screen.getByRole('dialog'));
const full = () => dialog().getByAltText('Pier');
const preview = () => dialog().queryByTestId('lightbox-preview');

describe('photo sizes in the journal', () => {
  beforeAll(() => setAppLocale('en'));

  it('a page never asks for an original', () => {
    render(
      <Book>
        <PhotoView {...common} element={photo} trip={tripWith()} />
        <PhotoStripView {...common} element={{ id: 's', type: 'photo-strip', attachmentIds: ['b', 'c'], ...box } as unknown as PhotoStripElement} trip={tripWith()} />
        <GalleryView {...common} element={{ id: 'g', type: 'gallery', scope: 'all', layout: 'grid', ...box } as unknown as GalleryElement} trip={tripWith('d', 'e')} />
      </Book>
    );
    expect(sources()).toEqual([
      '/api/attachments/a?size=page',
      '/api/attachments/b?size=thumb',
      '/api/attachments/c?size=thumb',
      '/api/attachments/d?size=thumb',
      '/api/attachments/e?size=thumb',
    ]);
  });

  it('a gallery of one photo fills its frame, so it takes the page size', () => {
    render(<GalleryView {...common} element={{ id: 'g', type: 'gallery', scope: 'all', layout: 'grid', ...box } as unknown as GalleryElement} trip={tripWith('d')} />);
    expect(sources()).toEqual(['/api/attachments/d?size=page']);
  });

  it('a share link asks for small versions too', () => {
    render(<PhotoView {...common} element={photo} trip={tripWith()} shareToken="tok" />);
    expect(sources()).toEqual(['/api/shares/tok/attachments/a?size=page']);
  });

  it('opening a photo shows the small version at once and the original when it has arrived', () => {
    render(<Book><PhotoView {...common} element={photo} trip={tripWith()} /></Book>);
    fireEvent.click(screen.getByRole('button', { name: /Open photo/ }));
    expect(preview()).toHaveAttribute('src', '/api/attachments/a?size=page');
    expect(full()).toHaveAttribute('src', '/api/attachments/a');
    const loading = full();
    fireEvent.load(loading);
    expect(preview()).toBeNull();
    expect(full()).toBe(loading);
  });

  it('the next photo starts from its own small version', () => {
    render(
      <Book>
        <PhotoStripView {...common} element={{ id: 's', type: 'photo-strip', attachmentIds: ['b', 'c'], caption: 'Pier', ...box } as unknown as PhotoStripElement} trip={tripWith()} />
      </Book>
    );
    fireEvent.click(screen.getAllByRole('button', { name: /Open photo/ })[0]);
    fireEvent.load(full());
    fireEvent.click(dialog().getByRole('button', { name: /next/i }));
    expect(preview()).toHaveAttribute('src', '/api/attachments/c?size=thumb');
    expect(full()).toHaveAttribute('src', '/api/attachments/c');
  });

  it('an original that cannot be loaded says so', () => {
    render(<Book><PhotoView {...common} element={photo} trip={tripWith()} /></Book>);
    fireEvent.click(screen.getByRole('button', { name: /Open photo/ }));
    fireEvent.error(full());
    expect(preview()).toBeNull();
    expect(dialog().getByTestId('book-image-missing')).toBeInTheDocument();
  });

  it('a photo whose small version failed opens nothing', () => {
    render(<Book><PhotoView {...common} element={photo} trip={tripWith()} /></Book>);
    fireEvent.error(document.querySelector('img')!);
    expect(screen.queryByRole('button', { name: /Open photo/ })).toBeNull();
  });
});
