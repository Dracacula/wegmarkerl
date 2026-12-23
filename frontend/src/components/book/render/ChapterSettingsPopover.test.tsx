import { useState } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import type { FillMode } from '../domain/chapterTypes';
import { ChapterSettingsPopover } from './ChapterSettingsPopover';

function setup({ ownChapter = true, fillMode = 'assist' as FillMode } = {}) {
  const onOpenFill = vi.fn();
  function Host() {
    const [open, setOpen] = useState(true);
    return <ChapterSettingsPopover ownChapter={ownChapter} fillMode={fillMode} chapterName="Vienna" design={false} open={open} onOpenChange={setOpen} onOpenFill={onOpenFill} />;
  }
  render(<Host />);
  return { onOpenFill };
}

beforeAll(() => setAppLocale('en'));

describe('ChapterSettingsPopover', () => {
  it('holds the fill row alone and names an own chapter as such', async () => {
    setup();
    expect(await screen.findByText('Vienna, your chapter')).toBeInTheDocument();
    expect(screen.getByTestId('chapter-fill-row')).toHaveTextContent('Assist');
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });

  it('the fill row closes the card and hands over to the fill dialog', async () => {
    const { onOpenFill } = setup({ ownChapter: false });
    expect(await screen.findByText('Vienna')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('chapter-fill-row'));
    expect(onOpenFill).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByTestId('chapter-settings-popover')).toBeNull());
  });

  it('speaks German', async () => {
    setAppLocale('de');
    setup({ fillMode: 'manual' });
    expect(await screen.findByRole('heading', { name: 'Kapiteleinstellungen' })).toBeInTheDocument();
    expect(screen.getByTestId('chapter-fill-row')).toHaveTextContent('Wie sich dieses Kapitel füllt');
    setAppLocale('en');
  });
});
