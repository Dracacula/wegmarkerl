// @vitest-environment node
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const SOURCE = readFileSync('public/map-cache-sw.js', 'utf8');
const TILE = 'https://tile.example.org/12/2200/1430.png';
const STYLE = 'https://tiles.example.org/styles/liberty';
const DAY = 24 * 60 * 60 * 1000;

function loadWorker() {
  const stored = new Map<string, Response>();
  const cache = {
    match: async (url: string) => stored.get(url)?.clone(),
    put: vi.fn(async (url: string, response: Response) => {
      stored.delete(url);
      stored.set(url, response);
    }),
    keys: async () => [...stored.keys()],
    delete: async (url: string) => stored.delete(url),
  };
  const handlers: Record<string, (event: unknown) => void> = {};
  const network = vi.fn<(request: Request) => Promise<Response>>();
  const self = {
    addEventListener: (type: string, handler: (event: unknown) => void) => (handlers[type] = handler),
    location: { origin: 'http://127.0.0.1:24434' },
  };
  new Function('self', 'caches', 'fetch', SOURCE)(self, { open: async () => cache }, network);

  const get = async (url: string, init: RequestInit = {}) => {
    let answer: Promise<Response> | undefined;
    const pending: Promise<unknown>[] = [];
    handlers.fetch({
      request: new Request(url, { mode: 'cors', ...init }),
      respondWith: (response: Promise<Response>) => (answer = response),
      waitUntil: (work: Promise<unknown>) => pending.push(work),
    });
    const response = await answer;
    await Promise.all(pending);
    return response;
  };
  return { get, network, cache, stored };
}

const ok = (text: string) => new Response(text, { status: 200, headers: { 'content-type': 'image/png' } });

describe('map cache worker', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));

  it('shows a map piece seen before without a connection, however old it is', async () => {
    const { get, network } = loadWorker();
    network.mockResolvedValueOnce(ok('tile'));
    await get(TILE);
    network.mockRejectedValue(new TypeError('offline'));

    expect(await (await get(TILE))?.text()).toBe('tile');
    vi.setSystemTime(Date.now() + 60 * DAY);
    const old = await get(TILE);
    expect(await old?.text()).toBe('tile');
    expect(old?.headers.get('content-type')).toBe('image/png');
    expect(network).toHaveBeenCalledTimes(2);
  });

  it('asks for a tile again after two weeks, and for a style whenever there is a connection', async () => {
    const { get, network } = loadWorker();
    network.mockImplementation(async () => ok('new'));
    await get(TILE);
    await get(STYLE);
    await get(TILE);
    await get(STYLE);
    expect(network).toHaveBeenCalledTimes(3);

    vi.setSystemTime(Date.now() + 15 * DAY);
    await get(TILE);
    expect(network).toHaveBeenCalledTimes(4);
  });

  it('keeps the saved piece when the map server has trouble, and never saves an error', async () => {
    const { get, network, stored } = loadWorker();
    network.mockResolvedValueOnce(ok('style'));
    await get(STYLE);
    network.mockResolvedValue(new Response('busy', { status: 503 }));

    expect(await (await get(STYLE))?.text()).toBe('style');
    expect((await get(TILE))?.status).toBe(503);
    expect([...stored.keys()]).toEqual([STYLE]);
  });

  it('fails like the network does for a piece it never saw', async () => {
    const { get, network } = loadWorker();
    network.mockRejectedValue(new TypeError('offline'));
    await expect(get(TILE)).rejects.toThrow('offline');
  });

  it('leaves the app itself, Google tiles and parts of large files alone', async () => {
    const { get, network } = loadWorker();
    for (const [url, init] of [
      ['http://127.0.0.1:24434/api/trips', {}],
      ['http://127.0.0.1:24434/api/map/tiles/1/2/3', {}],
      ['http://127.0.0.1:24434/assets/index.js', {}],
      ['https://maps.example.org/region.pmtiles', { headers: { range: 'bytes=0-99' } }],
      [TILE, { method: 'POST' }],
    ] as const) {
      expect(await get(url, init)).toBeUndefined();
    }
    expect(network).not.toHaveBeenCalled();
  });

  it('makes room again after every start, because Android ends the worker long before it has saved many pieces', async () => {
    const { get, network, stored } = loadWorker();
    for (let i = 0; i < 2600; i += 1) stored.set(`https://tile.example.org/old/${i}.png`, ok('old'));
    network.mockResolvedValue(ok('tile'));
    await get(TILE);
    expect(stored.size).toBe(2500);
    expect(stored.has(TILE)).toBe(true);
  });

  it('forgets the oldest pieces first when there are too many, and still answers when the phone is full', async () => {
    const { get, network, stored, cache } = loadWorker();
    network.mockImplementation(async () => ok('tile'));
    for (let i = 0; i < 2600; i += 1) stored.set(`https://tile.example.org/old/${i}.png`, ok('old'));
    cache.put.mockRejectedValueOnce(new DOMException('full', 'QuotaExceededError'));
    vi.spyOn(console, 'warn').mockImplementationOnce(() => {});

    expect(await (await get(TILE))?.text()).toBe('tile');
    expect(stored.size).toBe(2500);
    expect(stored.has('https://tile.example.org/old/0.png')).toBe(false);
    expect(stored.has('https://tile.example.org/old/2599.png')).toBe(true);
  });
});
