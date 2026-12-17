import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api, setCsrfToken } from './api';
import type { AtlasResponseDto, JournalResponseDto } from './types';

const SAMPLE_ATLAS: AtlasResponseDto = {
  countries: [
    {
      code: 'AT',
      state: 'Scratched',
      firstVisit: {
        tripId: 'trip-1',
        tripTitle: 'Vienna Weekend',
        startDate: '2026-05-01',
        endDate: '2026-05-03',
      },
      availableOn: null,
      strokes: null,
    },
    {
      code: 'IT',
      state: 'UnderFoil',
      firstVisit: {
        tripId: 'trip-2',
        tripTitle: 'Dolomites',
        startDate: '2026-08-10',
        endDate: '2026-08-15',
      },
      availableOn: null,
      strokes: '[[0.1,0.2],[0.3,0.4]]',
    },
    {
      code: 'JP',
      state: 'Planned',
      firstVisit: null,
      availableOn: '2027-04-01',
      strokes: null,
    },
  ],
  scratchedCount: 1,
  underFoilCount: 1,
  plannedCount: 1,
  routes: [
    {
      tripId: 'trip-1',
      stops: [
        { latitude: 48.2082, longitude: 16.3738, countryCode: 'AT' },
        { latitude: 47.8095, longitude: 13.055, countryCode: 'AT' },
      ],
    },
    {
      tripId: 'trip-2',
      stops: [{ latitude: 46.5405, longitude: 12.1357, countryCode: 'IT' }],
    },
  ],
};

const SAMPLE_JOURNAL: JournalResponseDto = {
  today: '2026-06-01',
  trips: [
    {
      tripId: 'trip-1',
      title: 'Vienna Weekend',
      startDate: '2026-05-01',
      endDate: '2026-05-03',
      countries: [{ code: 'AT', state: 'Scratched', isFirstVisit: true }],
      stops: [
        {
          title: 'Stephansdom',
          countryCode: 'AT',
          latitude: 48.2085,
          longitude: 16.3731,
        },
      ],
      note: 'Coffee and strudel in the rain.',
      imageAttachmentIds: ['img-1'],
      images: [{ id: 'img-1', label: 'Cathedral square' }],
      canUploadPhotos: true,
    },
  ],
  scratchedCount: 1,
  underFoilCount: 0,
};

describe('api.atlas', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    setCsrfToken('csrf-test-token');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
    setCsrfToken(null);
  });

  it('get fetches /api/atlas with GET and returns parsed AtlasResponseDto', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(SAMPLE_ATLAS), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const res = await api.atlas.get();

    expect(res).toEqual(SAMPLE_ATLAS);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/atlas');
    expect(init?.method).toBe('GET');
    expect(init?.credentials).toBe('include');
    const headers = init?.headers as Headers;
    expect(headers.get('X-CSRF-Token')).toBeNull();
  });

  it('saveScratch sends PUT with encoded country code, JSON strokes body, and CSRF token', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

    const result = await api.atlas.saveScratch('it/test', '[[0.2,0.5]]');

    expect(result).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/atlas/countries/it%2Ftest/scratch');
    expect(init?.method).toBe('PUT');
    expect(init?.credentials).toBe('include');
    expect(init?.body).toBe(JSON.stringify({ strokes: '[[0.2,0.5]]' }));
    const headers = init?.headers as Headers;
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.get('X-CSRF-Token')).toBe('csrf-test-token');
  });

  it('reveal sends POST with encoded country code and CSRF token and handles 204', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

    const result = await api.atlas.reveal('AT 1');

    expect(result).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/atlas/countries/AT%201/reveal');
    expect(init?.method).toBe('POST');
    expect(init?.credentials).toBe('include');
    expect(init?.body).toBeUndefined();
    const headers = init?.headers as Headers;
    expect(headers.get('X-CSRF-Token')).toBe('csrf-test-token');
  });

  it('propagates ApiError with status and detail on non-OK responses', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: 'Country is not under foil' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    await expect(api.atlas.saveScratch('FR', '[]')).rejects.toMatchObject({
      name: 'ApiError',
      status: 404,
      message: 'Country is not under foil',
    });

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: 'Invalid country code' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    await expect(api.atlas.reveal('ZZ')).rejects.toBeInstanceOf(ApiError);
  });

  it('journal fetches /api/atlas/journal with GET and returns parsed JournalResponseDto', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(SAMPLE_JOURNAL), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const res = await api.atlas.journal();

    expect(res).toEqual(SAMPLE_JOURNAL);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/atlas/journal');
    expect(init?.method).toBe('GET');
    expect(init?.credentials).toBe('include');
    const headers = init?.headers as Headers;
    expect(headers.get('X-CSRF-Token')).toBeNull();
  });

  it('saveJournalNote sends PUT to /api/trips/{tripId}/journal-note with JSON text body and CSRF token', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

    const result = await api.atlas.saveJournalNote('trip-1/a', 'Rainy afternoon in Graz.');

    expect(result).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/trips/trip-1%2Fa/journal-note');
    expect(init?.method).toBe('PUT');
    expect(init?.credentials).toBe('include');
    expect(init?.body).toBe(JSON.stringify({ text: 'Rainy afternoon in Graz.' }));
    const headers = init?.headers as Headers;
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.get('X-CSRF-Token')).toBe('csrf-test-token');
  });

  it('saveJournalNote propagates ApiError on validation failure', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: 'Journal note must be at most 2000 characters.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    await expect(api.atlas.saveJournalNote('trip-1', 'x'.repeat(2001))).rejects.toMatchObject({
      name: 'ApiError',
      status: 400,
      message: 'Journal note must be at most 2000 characters.',
    });
  });
});
