import { beforeAll, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import { BookImage } from './BookImage';

describe('BookImage', () => {
  beforeAll(() => setAppLocale('en'));

  it('shows the image, and a placeholder once it fails to load', () => {
    const { rerender } = render(<BookImage src="/a.jpg" alt="Tram" />);
    expect(screen.getByAltText('Tram')).toBeInTheDocument();
    expect(screen.queryByTestId('book-image-missing')).toBeNull();

    fireEvent.error(screen.getByAltText('Tram'));
    expect(screen.queryByAltText('Tram')).toBeNull();
    expect(screen.getByTestId('book-image-missing')).toHaveTextContent('This photo is no longer available');

    rerender(<BookImage src="/b.jpg" alt="Tram" />);
    expect(screen.getByAltText('Tram')).toBeInTheDocument();
  });
});
