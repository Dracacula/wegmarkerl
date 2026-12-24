import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import { BookActionsContext, type BookActions } from '../BookActionsContext';
import { CountryTrigger, LightboxTrigger } from './ActionTriggers';

const images = [{ url: '/a.jpg', label: 'Tram' }];

function withActions(actions: BookActions | null, ui: React.ReactNode) {
  return render(<BookActionsContext.Provider value={actions}>{ui}</BookActionsContext.Provider>);
}

describe('action triggers', () => {
  beforeAll(() => setAppLocale('en'));

  it('opens the Atlas from a stamp only in the owner read view', () => {
    const openCountry = vi.fn();
    const openLightbox = vi.fn();
    const owner = withActions(
      { openLightbox, openCountry },
      <CountryTrigger code="PT" name="Portugal" mode="read"><i /></CountryTrigger>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open Portugal in the Atlas' }));
    expect(openCountry).toHaveBeenCalledWith('PT');
    owner.unmount();

    for (const [actions, mode] of [
      [{ openLightbox }, 'read'],
      [{ openLightbox, openCountry }, 'share'],
      [{ openLightbox, openCountry }, 'design'],
      [null, 'read'],
    ] as const) {
      const view = withActions(actions, <CountryTrigger code="PT" name="Portugal" mode={mode}><i /></CountryTrigger>);
      expect(screen.queryByRole('button')).toBeNull();
      view.unmount();
    }
  });

  it('opens a photo full size for readers and share visitors but not while designing', () => {
    const openLightbox = vi.fn();
    const view = withActions({ openLightbox }, <LightboxTrigger images={images} index={0} mode="share"><i /></LightboxTrigger>);
    const button = screen.getByRole('button', { name: 'Open photo: Tram' });
    fireEvent.click(button);
    expect(openLightbox).toHaveBeenCalledWith(images, 0, button);
    view.unmount();

    withActions({ openLightbox }, <LightboxTrigger images={images} index={0} mode="design"><i /></LightboxTrigger>);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
