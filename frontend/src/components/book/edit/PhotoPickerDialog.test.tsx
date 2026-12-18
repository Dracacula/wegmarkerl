import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import type { AttachmentDto } from '@/lib/types';
import { PhotoPickerDialog, type PhotoPickRequest } from './PhotoPickerDialog';

beforeAll(() => setAppLocale('en'));

const request = (): PhotoPickRequest => ({ tripId: 't1', onPick: vi.fn() });

function show(req: PhotoPickRequest | null, uploadPhoto: (tripId: string, file: File) => Promise<AttachmentDto>) {
  return (
    <PhotoPickerDialog request={req} trip={undefined} photos={[]} ofDay={false} uploadPhoto={uploadPhoto} onClose={vi.fn()} />
  );
}

describe('PhotoPickerDialog upload errors', () => {
  it('a failed upload is shown and does not come back the next time the picker opens', async () => {
    const upload = vi.fn().mockRejectedValue(new Error('too big'));
    const first = request();
    const { rerender } = render(show(first, upload));
    fireEvent.change(await screen.findByTestId('photo-upload'), { target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('The photo could not be uploaded');

    rerender(show(null, upload));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    rerender(show(request(), upload));
    expect(await screen.findByTestId('photo-upload')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
