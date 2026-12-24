import { beforeAll, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { useMemo, useState } from 'react';
import { setAppLocale } from '@/i18n';
import { BookActionsContext, type BookActions } from '../BookActionsContext';
import { FailedImagesProvider } from '../FailedImages';
import { Lightbox, type LightboxState } from '../Lightbox';
import { BookImage } from './BookImage';
import { LightboxTrigger } from './ActionTriggers';

const group = [
  { url: '/a.jpg', label: 'Alpha' },
  { url: '/b.jpg', label: 'Bravo' },
  { url: '/c.jpg', label: 'Charlie' },
];

function Book() {
  const [state, setState] = useState<LightboxState | null>(null);
  const actions = useMemo<BookActions>(
    () => ({ openLightbox: (images, index, origin) => setState({ images, index, origin }) }),
    []
  );
  return (
    <FailedImagesProvider>
      <BookActionsContext.Provider value={actions}>
        {group.map((image, i) => (
          <div key={image.url} data-testid={`slot-${i}`}>
            <LightboxTrigger images={group} index={i} mode="read">
              <BookImage src={image.url} alt={image.label} />
            </LightboxTrigger>
          </div>
        ))}
        <Lightbox
          state={state}
          onIndexChange={(index) => setState((cur) => (cur ? { ...cur, index } : cur))}
          onClose={() => setState(null)}
        />
      </BookActionsContext.Provider>
    </FailedImagesProvider>
  );
}

const shown = () => within(screen.getByRole('dialog')).queryByAltText(/Alpha|Bravo|Charlie/)?.getAttribute('alt');

describe('failed photos and the lightbox', () => {
  beforeAll(() => setAppLocale('en'));

  it('a failed photo is no lightbox button and a click opens nothing', () => {
    render(<Book />);
    fireEvent.error(screen.getByAltText('Bravo'));
    expect(screen.queryByRole('button', { name: 'Open photo: Bravo' })).toBeNull();
    expect(screen.getAllByRole('button', { name: /Open photo/ })).toHaveLength(2);
    fireEvent.click(screen.getByTestId('book-image-missing'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens from a group without the failed photos and steps over them', () => {
    render(<Book />);
    fireEvent.error(screen.getByAltText('Bravo'));
    fireEvent.click(screen.getByRole('button', { name: 'Open photo: Charlie' }));
    expect(shown()).toBe('Charlie');
    fireEvent.click(screen.getByRole('button', { name: 'Previous photo' }));
    expect(shown()).toBe('Alpha');
    fireEvent.click(screen.getByRole('button', { name: 'Next photo' }));
    expect(shown()).toBe('Charlie');
  });

  it('shows the placeholder when a photo fails inside the lightbox, and navigation still works', () => {
    render(<Book />);
    fireEvent.click(screen.getByRole('button', { name: 'Open photo: Alpha' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next photo' }));
    fireEvent.error(within(screen.getByRole('dialog')).getByAltText('Bravo'));
    expect(within(screen.getByRole('dialog')).getByTestId('book-image-missing')).toHaveTextContent('This photo is no longer available');
    fireEvent.click(screen.getByRole('button', { name: 'Next photo' }));
    expect(shown()).toBe('Charlie');
  });

  it('tries failed photos again once the browser is back online', () => {
    render(<Book />);
    fireEvent.error(screen.getByAltText('Bravo'));
    expect(screen.getByTestId('book-image-missing')).toBeInTheDocument();
    fireEvent(window, new Event('online'));
    expect(screen.queryByTestId('book-image-missing')).toBeNull();
    expect(screen.getByRole('button', { name: 'Open photo: Bravo' })).toBeInTheDocument();
  });

  it('tries a mounted photo without a viewer button again too, as in design mode', () => {
    render(
      <FailedImagesProvider>
        <BookImage src="/plain.jpg" alt="Plain" />
      </FailedImagesProvider>
    );
    fireEvent.error(screen.getByAltText('Plain'));
    expect(screen.getByTestId('book-image-missing')).toBeInTheDocument();
    fireEvent(window, new Event('online'));
    expect(screen.getByAltText('Plain')).toBeInTheDocument();
  });
});
