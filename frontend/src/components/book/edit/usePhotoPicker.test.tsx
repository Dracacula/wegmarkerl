import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import type { AttachmentDto, JournalTripDto } from '@/lib/types';
import type { PhotoElement } from '../domain/chapterTypes';
import { boxFor } from '../domain/photoFit';
import { usePhotoPicker, type PhotoFitRequest } from './usePhotoPicker';
import type { PhotoPickRequest } from './PhotoPickerDialog';

beforeAll(() => setAppLocale('en'));
beforeEach(() => {
  URL.createObjectURL = vi.fn(() => `blob:${Math.random()}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.restoreAllMocks());

const trips = [{ tripId: 't1', images: [{ id: 'att-1', label: 'one' }] }] as unknown as JournalTripDto[];
const element: PhotoElement = { id: 'p', type: 'photo', attachmentId: '', frame: 'clean', x: 20, y: 30, w: 38, h: 30, rotation: 0, zIndex: 1 };
const file = new File(['x'], 'a.jpg', { type: 'image/jpeg' });

function mount(uploadPhoto: (tripId: string, file: File) => Promise<AttachmentDto> = vi.fn()) {
  let api!: ReturnType<typeof usePhotoPicker>;
  function Host() {
    api = usePhotoPicker({ trips, uploadPhoto });
    return api.dialog;
  }
  render(<Host />);
  return { open: (r: PhotoPickRequest) => act(() => api.open(r)), fit: (r: PhotoFitRequest) => act(() => api.fit(r)) };
}

const request = (presets = true) => ({ tripId: 't1', into: { element, presets }, onPick: vi.fn<PhotoPickRequest['onPick']>() });
const loadPhoto = (w: number, h: number) => {
  const image = screen.getByTestId('fit-image');
  Object.defineProperties(image, { naturalWidth: { value: w, configurable: true }, naturalHeight: { value: h, configurable: true } });
  fireEvent.load(image);
};
const placed = (req: ReturnType<typeof request>) => req.onPick.mock.calls[0] as Required<Parameters<PhotoPickRequest['onPick']>>;

describe('the fit step after a pick', () => {
  it('starts in the shape of the photo and places it with one press', async () => {
    const req = request();
    mount().open(req);
    fireEvent.click(await screen.findByTestId('photo-choice-att-1'));
    await screen.findByTestId('photo-fit-dialog');
    loadPhoto(900, 1200);
    expect(screen.getByTestId('fit-shape-portrait')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('fit-size-medium')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByTestId('fit-done'));
    const [id, { box, fit }] = placed(req);
    expect(id).toBe('att-1');
    expect(box).toMatchObject(boxFor('portrait', 'medium'));
    expect(fit).toBeUndefined();
    await waitFor(() => expect(screen.queryByTestId('photo-fit-dialog')).toBeNull());
  });

  it('keeps the size of an element that has its own', async () => {
    const req = request(false);
    mount().open(req);
    fireEvent.click(await screen.findByTestId('photo-choice-att-1'));
    await screen.findByTestId('photo-fit-dialog');
    loadPhoto(900, 1200);
    fireEvent.click(screen.getByTestId('fit-done'));
    expect(placed(req)[1].box).toMatchObject({ x: 20, y: 30, w: 38, h: 30 });
  });

  it('hands over the chosen size, zoom and position; the photo loading late does not undo a choice', async () => {
    const req = request();
    mount().open(req);
    fireEvent.click(await screen.findByTestId('photo-choice-att-1'));
    fireEvent.click(await screen.findByTestId('fit-size-large'));
    fireEvent.click(screen.getByTestId('fit-shape-square'));
    loadPhoto(900, 1200);
    fireEvent.change(screen.getByTestId('fit-zoom'), { target: { value: '2' } });
    fireEvent.keyDown(screen.getByTestId('fit-photo'), { key: 'ArrowRight' });
    fireEvent.click(screen.getByTestId('fit-done'));
    const [, { box, fit }] = placed(req);
    expect(box).toMatchObject(boxFor('square', 'large'));
    expect(fit!.zoom).toBe(2);
    expect(fit!.x).toBeLessThan(0.5);
    expect(fit!.y).toBe(0.5);
  });

  it('0 and Reset return to the whole centred photo', async () => {
    const req = request();
    mount().open(req);
    fireEvent.click(await screen.findByTestId('photo-choice-att-1'));
    const stage = await screen.findByTestId('fit-photo');
    fireEvent.keyDown(stage, { key: '+' });
    fireEvent.keyDown(stage, { key: '0' });
    expect(screen.getByTestId('fit-zoom')).toHaveValue('1');
    fireEvent.click(screen.getByTestId('fit-zoom-in'));
    fireEvent.click(screen.getByTestId('fit-reset'));
    fireEvent.click(screen.getByTestId('fit-done'));
    expect(placed(req)[1].fit).toBeUndefined();
  });

  it('Back returns to the choice, closing places nothing', async () => {
    const req = request();
    mount().open(req);
    fireEvent.click(await screen.findByTestId('photo-choice-att-1'));
    fireEvent.click(await screen.findByText('Back'));
    expect(await screen.findByTestId('photo-choice-att-1')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('photo-choice-att-1'));
    fireEvent.click(within('photo-fit-dialog', 'Close'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(req.onPick).not.toHaveBeenCalled();
  });

  it('warns before a photo gets blurry, without blocking it', async () => {
    mount().open(request());
    fireEvent.click(await screen.findByTestId('photo-choice-att-1'));
    await screen.findByTestId('fit-photo');
    loadPhoto(400, 300);
    expect(screen.queryByTestId('fit-blurry')).toBeNull();
    fireEvent.click(screen.getByTestId('fit-size-large'));
    expect(screen.getByTestId('fit-blurry')).toBeInTheDocument();
    expect(screen.getByTestId('fit-done')).toBeEnabled();
  });
});

function within(testId: string, label: string) {
  return screen.getByTestId(testId).querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
}

describe('the fit step during an upload', () => {
  const choose = async () => fireEvent.change(await screen.findByTestId('photo-upload'), { target: { files: [file] } });

  it('opens at once and unlocks when the upload is done, keeping the fit', async () => {
    let finish!: (a: AttachmentDto) => void;
    const req = request();
    mount(() => new Promise((resolve) => (finish = resolve))).open(req);
    await choose();
    expect(await screen.findByTestId('fit-done')).toBeDisabled();
    fireEvent.change(screen.getByTestId('fit-zoom'), { target: { value: '1.5' } });
    await act(async () => finish({ id: 'new' } as AttachmentDto));
    expect(screen.getByTestId('fit-done')).toBeEnabled();
    fireEvent.click(screen.getByTestId('fit-done'));
    expect(placed(req)[0]).toBe('new');
    expect(placed(req)[1].fit!.zoom).toBe(1.5);
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
  });

  it('a failed upload keeps the fit and can be tried again', async () => {
    const upload = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ id: 'new' });
    const req = request();
    mount(upload).open(req);
    await choose();
    fireEvent.change(await screen.findByTestId('fit-zoom'), { target: { value: '2' } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Your fit is kept');
    expect(screen.getByTestId('fit-done')).toBeDisabled();
    fireEvent.click(screen.getByText('Try again'));
    await waitFor(() => expect(screen.getByTestId('fit-done')).toBeEnabled());
    fireEvent.click(screen.getByTestId('fit-done'));
    expect(placed(req)[1].fit!.zoom).toBe(2);
  });

  it('an upload that ends after the step was left places nothing', async () => {
    let finish!: (a: AttachmentDto) => void;
    const req = request();
    mount(() => new Promise((resolve) => (finish = resolve))).open(req);
    await choose();
    fireEvent.click(await screen.findByText('Back'));
    await act(async () => finish({ id: 'late' } as AttachmentDto));
    expect(screen.getByTestId('photo-choice-att-1')).toBeInTheDocument();
    expect(req.onPick).not.toHaveBeenCalled();
  });
});

describe('fitting a gallery', () => {
  it('steps through the photos and keeps a fit for each; shape and size belong to the layout', async () => {
    const onDone = vi.fn();
    mount().fit({ subject: { index: 1, items: [{ id: 'a', src: 'a', label: '', fit: { x: 0, y: 0, zoom: 3 } }, { id: 'b', src: 'b', label: '' }] }, onDone });
    expect(await screen.findByText('Photo 2 of 2')).toBeInTheDocument();
    expect(screen.queryByTestId('fit-size-large')).toBeNull();
    expect(screen.queryByText('Back')).toBeNull();
    fireEvent.change(screen.getByTestId('fit-zoom'), { target: { value: '2' } });
    fireEvent.click(screen.getByTestId('fit-next'));
    expect(screen.getByTestId('fit-zoom')).toHaveValue('3');
    fireEvent.click(screen.getByTestId('fit-reset'));
    fireEvent.click(screen.getByTestId('fit-done'));
    expect(onDone).toHaveBeenCalledWith({ fits: { a: undefined, b: { x: 0.5, y: 0.5, zoom: 2 } }, box: undefined });
    await waitFor(() => expect(screen.queryByTestId('photo-fit-dialog')).toBeNull());
  });
});
