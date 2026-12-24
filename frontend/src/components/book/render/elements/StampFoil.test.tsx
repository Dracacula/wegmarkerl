import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import { STAMP_DESIGN_IDS } from '../../config/stampDesigns';
import { STAMP_SILHOUETTES } from '../../config/stampSilhouettes';
import { StampFoil } from './StampFoil';

const MIN_READABLE_SHARE = 0.6;

describe('StampFoil German text', () => {
  beforeAll(() => setAppLocale('de'));
  afterAll(() => setAppLocale('en'));

  it.each(STAMP_DESIGN_IDS)('keeps the longer German words readable inside the %s silhouette', (design) => {
    const { container, getByTestId } = render(<StampFoil countryCode="AE" countryName="Vereinigte Arabische Emirate" design={design} />);
    expect(getByTestId('book-stamp-foil-AE')).toHaveTextContent('Atlas öffnen'.toUpperCase());
    const { unlock } = STAMP_SILHOUETTES[design].foil;
    for (const text of container.querySelectorAll('text[font-weight="500"]')) {
      expect(Number(text.getAttribute('font-size'))).toBeGreaterThanOrEqual(unlock.size * MIN_READABLE_SHARE);
    }
  });
});
