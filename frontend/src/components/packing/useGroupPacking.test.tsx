import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@/i18n';
import { ToastProvider } from '@/components/ui';
import { ApiError } from '@/lib/api';
import type {
  GroupPackingCardDto,
  GroupPackingCategoryDto,
  GroupPackingItemDto,
  PackingListDto,
  PackingShareToggleResponse,
} from '@/lib/types';
import { packingQueryKey, usePackingList } from './usePackingList';
import { groupPackingQueryKey, useGroupPacking } from './useGroupPacking';

let mockOnline = true;
const mockOffline = vi.hoisted(() => ({
  cachePackingForOffline: vi.fn(async () => {}),
  cacheGroupPackingForOffline: vi.fn(async () => {}),
  getCachedGroupPacking: vi.fn(async (): Promise<GroupPackingCardDto | null> => null),
}));

vi.mock('@/lib/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/connection')>()),
  useCanReachTrips: () => mockOnline,
}));

vi.mock('@/lib/offline', () => ({
  cachePackingForOffline: mockOffline.cachePackingForOffline,
  cacheGroupPackingForOffline: mockOffline.cacheGroupPackingForOffline,
  getCachedGroupPacking: mockOffline.getCachedGroupPacking,
}));

vi.mock('@/app/AuthContext', () => ({
  useOptionalAuth: () => ({
    user: {
      id: 'u-me',
      email: 'alex@example.com',
      displayName: 'Alex',
      role: 'User',
      locale: 'en',
      csrfToken: 'tok',
      atlasWaiting: 0,
    },
  }),
}));

const mockShareCategory = vi.hoisted(() => vi.fn());
const mockPersonalApi = vi.hoisted(() => ({
  get: vi.fn(),
  putItem: vi.fn(),
}));
const mockGroupApi = vi.hoisted(() => ({
  get: vi.fn(),
  putCategory: vi.fn(),
  deleteCategory: vi.fn(),
  unshareCategory: vi.fn(),
  putItem: vi.fn(),
  patchItem: vi.fn(),
  deleteItem: vi.fn(),
}));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      packing: {
        ...actual.api.packing,
        get: mockPersonalApi.get,
        putItem: mockPersonalApi.putItem,
        shareCategory: mockShareCategory,
        group: mockGroupApi,
      },
    },
  };
});

function makeCard(): GroupPackingCardDto {
  return {
    categories: [
      {
        id: 'gcat-1',
        name: 'Camping gear',
        sortOrder: 0,
        unclaimedCount: 1,
        canDelete: true,
        items: [
          {
            id: 'g-1',
            categoryId: 'gcat-1',
            name: 'Tent',
            broughtByUserId: 'u-me',
            broughtByDisplayName: 'Alex',
            isBroughtByMe: true,
            isPacked: true,
            bagId: 'bag-1',
            sortOrder: 0,
            canDelete: true,
          },
          {
            id: 'g-2',
            categoryId: 'gcat-1',
            name: 'First-aid kit',
            broughtByUserId: null,
            broughtByDisplayName: null,
            isBroughtByMe: false,
            isPacked: false,
            bagId: null,
            sortOrder: 1,
            canDelete: true,
          },
        ],
      },
    ],
    unclaimedCount: 1,
    memberCount: 2,
  };
}

function makeWrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <ToastProvider>{children}</ToastProvider>
      </QueryClientProvider>
    );
  };
}

describe('useGroupPacking', () => {
  beforeEach(() => {
    mockOnline = true;
    vi.clearAllMocks();
  });

  it('fetches group card online and refreshes offline cache', async () => {
    const card = makeCard();
    mockGroupApi.get.mockResolvedValueOnce(card);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const { result } = renderHook(() => useGroupPacking('trip-1'), {
      wrapper: makeWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.groupQuery.data).toEqual(card));
    expect(mockGroupApi.get).toHaveBeenCalledWith('trip-1');
    expect(mockOffline.cacheGroupPackingForOffline).toHaveBeenCalledWith('trip-1', card);
  });

  it('falls back to cached group card when offline', async () => {
    mockOnline = false;
    const cached = makeCard();
    mockOffline.getCachedGroupPacking.mockResolvedValueOnce(cached);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const { result } = renderHook(() => useGroupPacking('trip-offline'), {
      wrapper: makeWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.groupQuery.data).toEqual(cached));
    expect(mockGroupApi.get).not.toHaveBeenCalled();
    expect(mockOffline.getCachedGroupPacking).toHaveBeenCalledWith('trip-offline');
  });

  it('adds, renames, and deletes a shared category with Undo restoring category and items', async () => {
    const initial = makeCard();
    const createdCat: GroupPackingCategoryDto = {
      id: 'gcat-2',
      name: 'Kitchen',
      sortOrder: 1,
      unclaimedCount: 0,
      canDelete: true,
      items: [],
    };
    mockGroupApi.get.mockResolvedValueOnce(initial);
    mockGroupApi.putCategory
      .mockResolvedValueOnce(createdCat)
      .mockResolvedValueOnce({ ...createdCat, name: 'Camp kitchen' })
      .mockResolvedValueOnce({ ...initial.categories[0], items: [] });
    mockGroupApi.deleteCategory.mockResolvedValueOnce(undefined);
    mockGroupApi.putItem
      .mockResolvedValueOnce({
        ...initial.categories[0].items[0],
        broughtByUserId: null,
        broughtByDisplayName: null,
        isBroughtByMe: false,
        isPacked: false,
        bagId: null,
      })
      .mockResolvedValueOnce(initial.categories[0].items[1]);
    mockGroupApi.patchItem.mockResolvedValueOnce(initial.categories[0].items[0]);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const personalList: PackingListDto = {
      id: 'list-1',
      bags: [{ id: 'bag-1', name: 'Suitcase', sortOrder: 0 }],
      categories: [],
      packedCount: 0,
      totalCount: 0,
    };
    queryClient.setQueryData(packingQueryKey('trip-cat-ops'), personalList);

    let hookApi!: ReturnType<typeof useGroupPacking>;
    function Harness() {
      hookApi = useGroupPacking('trip-cat-ops');
      return (
        <div>
          {hookApi.groupQuery.data?.categories
            .map((c) => `${c.id}:${c.name}(${c.items.length})`)
            .join('|')}
        </div>
      );
    }

    render(<Harness />, { wrapper: makeWrapper(queryClient) });
    await waitFor(() =>
      expect(screen.getByText('gcat-1:Camping gear(2)')).toBeInTheDocument()
    );

    let addedId: string | undefined;
    act(() => {
      addedId = hookApi.addCategory('  Kitchen  ', 'gcat-2');
      hookApi.renameCategory('gcat-2', 'Camp kitchen');
    });
    expect(addedId).toBe('gcat-2');

    await waitFor(() =>
      expect(
        screen.getByText('gcat-1:Camping gear(2)|gcat-2:Camp kitchen(0)')
      ).toBeInTheDocument()
    );
    expect(mockGroupApi.putCategory).toHaveBeenNthCalledWith(
      1,
      'trip-cat-ops',
      'gcat-2',
      'Kitchen'
    );
    expect(mockGroupApi.putCategory).toHaveBeenNthCalledWith(
      2,
      'trip-cat-ops',
      'gcat-2',
      'Camp kitchen'
    );

    // Delete gcat-1 and undo
    act(() => {
      hookApi.deleteCategory('gcat-1');
    });
    await waitFor(() =>
      expect(screen.getByText('gcat-2:Camp kitchen(0)')).toBeInTheDocument()
    );
    expect(mockGroupApi.deleteCategory).toHaveBeenCalledWith(
      'trip-cat-ops',
      'gcat-1'
    );

    const undoBtn = await screen.findByRole('button', { name: 'Undo' });
    fireEvent.click(undoBtn);

    await waitFor(() =>
      expect(
        screen.getByText('gcat-1:Camping gear(2)|gcat-2:Camp kitchen(0)')
      ).toBeInTheDocument()
    );
    expect(mockGroupApi.putCategory).toHaveBeenNthCalledWith(
      3,
      'trip-cat-ops',
      'gcat-1',
      'Camping gear'
    );
    expect(mockGroupApi.putItem).toHaveBeenCalledWith('trip-cat-ops', 'g-1', {
      categoryId: 'gcat-1',
      name: 'Tent',
      insertAtIndex: 0,
    });
    expect(mockGroupApi.putItem).toHaveBeenCalledWith('trip-cat-ops', 'g-2', {
      categoryId: 'gcat-1',
      name: 'First-aid kit',
      insertAtIndex: 1,
    });
    expect(mockGroupApi.patchItem).toHaveBeenCalledWith('trip-cat-ops', 'g-1', {
      broughtByMe: true,
      bagId: 'bag-1',
    });
  });

  it('shares a personal category and unshares a shared category, updating both caches and offline storage, and handles 409 conflict', async () => {
    const initialGroup = makeCard();
    const initialPersonal: PackingListDto = {
      id: 'list-1',
      bags: [{ id: 'bag-1', name: 'Suitcase', sortOrder: 0 }],
      categories: [
        {
          id: 'pcat-1',
          name: 'Snacks',
          sortOrder: 0,
          items: [
            {
              id: 'p-1',
              categoryId: 'pcat-1',
              name: 'Trail mix',
              bagId: null,
              sortOrder: 0,
            },
          ],
        },
      ],
      packedCount: 0,
      totalCount: 1,
    };

    const afterShare: PackingShareToggleResponse = {
      list: { ...initialPersonal, categories: [], totalCount: 0 },
      group: {
        ...initialGroup,
        categories: [
          ...initialGroup.categories,
          {
            id: 'pcat-1',
            name: 'Snacks',
            sortOrder: 1,
            unclaimedCount: 1,
            canDelete: true,
            items: [
              {
                id: 'p-1',
                categoryId: 'pcat-1',
                name: 'Trail mix',
                broughtByUserId: null,
                broughtByDisplayName: null,
                isBroughtByMe: false,
                isPacked: false,
                bagId: null,
                sortOrder: 0,
                canDelete: true,
              },
            ],
          },
        ],
        unclaimedCount: 2,
      },
    };

    const afterUnshare: PackingShareToggleResponse = {
      list: initialPersonal,
      group: initialGroup,
    };

    mockGroupApi.get
      .mockResolvedValueOnce(initialGroup)
      .mockResolvedValueOnce(initialGroup);
    mockShareCategory.mockResolvedValueOnce(afterShare);
    mockGroupApi.unshareCategory
      .mockResolvedValueOnce(afterUnshare)
      .mockRejectedValueOnce(
        new ApiError(409, 'Another member is bringing items in this category')
      );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(packingQueryKey('trip-share'), initialPersonal);

    let hookApi!: ReturnType<typeof useGroupPacking>;
    function Harness() {
      hookApi = useGroupPacking('trip-share');
      return (
        <div>
          {hookApi.groupQuery.data?.categories.map((c) => c.name).join(',')}
        </div>
      );
    }

    render(<Harness />, { wrapper: makeWrapper(queryClient) });
    await waitFor(() =>
      expect(screen.getByText('Camping gear')).toBeInTheDocument()
    );

    // Personal -> Shared
    await act(async () => {
      await hookApi.sharePersonalCategory('pcat-1');
    });
    expect(mockShareCategory).toHaveBeenCalledWith('trip-share', 'pcat-1');
    expect(
      queryClient.getQueryData<PackingListDto>(packingQueryKey('trip-share'))
    ).toEqual(afterShare.list);
    expect(
      queryClient.getQueryData<GroupPackingCardDto>(
        groupPackingQueryKey('trip-share')
      )
    ).toEqual(afterShare.group);
    expect(mockOffline.cachePackingForOffline).toHaveBeenCalledWith(
      'trip-share',
      afterShare.list
    );
    expect(mockOffline.cacheGroupPackingForOffline).toHaveBeenCalledWith(
      'trip-share',
      afterShare.group
    );
    expect(
      (await screen.findAllByText('Shared Snacks with the group')).length
    ).toBeGreaterThan(0);

    // Shared -> Personal
    await act(async () => {
      await hookApi.unshareGroupCategory('pcat-1');
    });
    expect(mockGroupApi.unshareCategory).toHaveBeenCalledWith(
      'trip-share',
      'pcat-1'
    );
    expect(
      queryClient.getQueryData<PackingListDto>(packingQueryKey('trip-share'))
    ).toEqual(afterUnshare.list);
    expect(
      queryClient.getQueryData<GroupPackingCardDto>(
        groupPackingQueryKey('trip-share')
      )
    ).toEqual(afterUnshare.group);
    expect(
      (await screen.findAllByText('Made Snacks personal')).length
    ).toBeGreaterThan(0);

    // Shared -> Personal 409 Conflict
    await act(async () => {
      await hookApi.unshareGroupCategory('gcat-1');
    });
    expect(
      (
        await screen.findAllByText(
          'Another member is bringing items in this category'
        )
      ).length
    ).toBeGreaterThan(0);
  });

  it('handles 409 Conflict on claimItem by rolling back, refetching, and showing an error toast', async () => {
    const initial = makeCard();
    const afterRefetch: GroupPackingCardDto = {
      ...initial,
      categories: [
        {
          ...initial.categories[0],
          items: [
            initial.categories[0].items[0],
            {
              ...initial.categories[0].items[1],
              broughtByUserId: 'u-other',
              broughtByDisplayName: 'Sam',
              isBroughtByMe: false,
            },
          ],
          unclaimedCount: 0,
        },
      ],
      unclaimedCount: 0,
    };

    mockGroupApi.get
      .mockResolvedValueOnce(initial)
      .mockResolvedValueOnce(afterRefetch);
    mockGroupApi.patchItem.mockRejectedValueOnce(
      new ApiError(409, 'This item is already being brought by another member.')
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    let hookApi!: ReturnType<typeof useGroupPacking>;
    function Harness() {
      hookApi = useGroupPacking('trip-conflict');
      return (
        <div>
          {hookApi.groupQuery.data?.categories[0]?.items[1]
            ?.broughtByDisplayName ?? 'nobody'}
        </div>
      );
    }

    render(<Harness />, { wrapper: makeWrapper(queryClient) });
    await waitFor(() => expect(screen.getByText('nobody')).toBeInTheDocument());

    act(() => {
      hookApi.claimItem('g-2');
    });

    await waitFor(() =>
      expect(
        screen.getAllByText(
          'This item is already being brought by another member.'
        ).length
      ).toBeGreaterThan(0)
    );
    await waitFor(() => expect(screen.getByText('Sam')).toBeInTheDocument());
    expect(mockGroupApi.get).toHaveBeenCalledTimes(2);
  });

  it('deletes a brought and packed item with Undo restoring via PUT and PATCH', async () => {
    const initial = makeCard();
    const restoredItem: GroupPackingItemDto = { ...initial.categories[0].items[0] };
    mockGroupApi.get.mockResolvedValueOnce(initial);
    mockGroupApi.deleteItem.mockResolvedValueOnce(undefined);
    mockGroupApi.putItem.mockResolvedValueOnce({
      ...restoredItem,
      broughtByUserId: null,
      broughtByDisplayName: null,
      isBroughtByMe: false,
      isPacked: false,
      bagId: null,
    });
    mockGroupApi.patchItem.mockResolvedValueOnce(restoredItem);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const personalList: PackingListDto = {
      id: 'list-1',
      bags: [{ id: 'bag-1', name: 'Suitcase', sortOrder: 0 }],
      categories: [],
      packedCount: 0,
      totalCount: 0,
    };
    queryClient.setQueryData(packingQueryKey('trip-undo'), personalList);

    let hookApi!: ReturnType<typeof useGroupPacking>;
    function Harness() {
      hookApi = useGroupPacking('trip-undo');
      return (
        <div>
          {hookApi.groupQuery.data?.categories[0]?.items
            .map((i) => `${i.id}:${i.bagId ?? 'none'}`)
            .join(',')}
        </div>
      );
    }

    render(<Harness />, { wrapper: makeWrapper(queryClient) });
    await waitFor(() =>
      expect(screen.getByText('g-1:bag-1,g-2:none')).toBeInTheDocument()
    );

    act(() => {
      hookApi.deleteItem('g-1');
    });

    await waitFor(() => expect(screen.getByText('g-2:none')).toBeInTheDocument());
    const undoBtn = await screen.findByRole('button', { name: 'Undo' });
    fireEvent.click(undoBtn);

    await waitFor(() =>
      expect(screen.getByText('g-1:bag-1,g-2:none')).toBeInTheDocument()
    );
    expect(mockGroupApi.putItem).toHaveBeenCalledWith('trip-undo', 'g-1', {
      categoryId: 'gcat-1',
      name: 'Tent',
      insertAtIndex: 0,
    });
    expect(mockGroupApi.patchItem).toHaveBeenCalledWith('trip-undo', 'g-1', {
      broughtByMe: true,
      bagId: 'bag-1',
    });
  });

  it('beginBagDelete serializes with in-flight packItem across categories, updates offline cache on commit, rolls back on failure, and repacks on Undo', async () => {
    const initial = makeCard();
    const afterRefetch = makeCard();
    mockGroupApi.get
      .mockResolvedValueOnce(initial)
      .mockResolvedValueOnce(afterRefetch);

    let resolvePack!: (item: GroupPackingItemDto) => void;
    const packPromise = new Promise<GroupPackingItemDto>((resolve) => {
      resolvePack = resolve;
    });
    const packedG2: GroupPackingItemDto = {
      ...initial.categories[0].items[1],
      broughtByUserId: 'u-me',
      broughtByDisplayName: 'Alex',
      isBroughtByMe: true,
      isPacked: true,
      bagId: 'bag-1',
    };
    mockGroupApi.patchItem
      .mockResolvedValueOnce({
        ...packedG2,
        isPacked: false,
        bagId: null,
      })
      .mockReturnValueOnce(packPromise)
      .mockResolvedValueOnce({
        ...initial.categories[0].items[0],
        bagId: 'bag-1',
        isPacked: true,
      })
      .mockResolvedValueOnce(packedG2);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const { result } = renderHook(() => useGroupPacking('trip-bag'), {
      wrapper: makeWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.groupQuery.data).toEqual(initial));

    let session!: ReturnType<typeof result.current.beginBagDelete>;
    act(() => {
      result.current.claimItem('g-2');
      result.current.packItem('g-2', 'bag-1');
      session = result.current.beginBagDelete('bag-1');
    });

    const info = await session.ready;
    expect(info.affectedGroupItemIds).toEqual(['g-1', 'g-2']);

    const unpacked = queryClient.getQueryData<GroupPackingCardDto>(
      groupPackingQueryKey('trip-bag')
    );
    expect(unpacked?.categories[0].items[0]).toMatchObject({
      id: 'g-1',
      isPacked: false,
      bagId: null,
    });
    expect(unpacked?.categories[0].items[1]).toMatchObject({
      id: 'g-2',
      isPacked: false,
      bagId: null,
    });

    await act(async () => {
      resolvePack(packedG2);
    });
    await session.priorNetworkSettled;
    const afterPackSettles = queryClient.getQueryData<GroupPackingCardDto>(
      groupPackingQueryKey('trip-bag')
    );
    expect(afterPackSettles?.categories[0].items[1]).toMatchObject({
      id: 'g-2',
      isPacked: false,
      bagId: null,
    });

    await act(async () => {
      session.resolveDelete();
    });
    await waitFor(() => {
      expect(mockOffline.cacheGroupPackingForOffline).toHaveBeenLastCalledWith(
        'trip-bag',
        expect.objectContaining({
          categories: expect.arrayContaining([
            expect.objectContaining({
              id: 'gcat-1',
              items: expect.arrayContaining([
                expect.objectContaining({ id: 'g-1', bagId: null, isPacked: false }),
                expect.objectContaining({ id: 'g-2', bagId: null, isPacked: false }),
              ]),
            }),
          ]),
        })
      );
    });

    await act(async () => {
      session.repackAfterUndo(Promise.resolve());
    });
    await waitFor(() => {
      expect(mockGroupApi.patchItem).toHaveBeenCalledWith('trip-bag', 'g-1', {
        bagId: 'bag-1',
      });
      expect(mockGroupApi.patchItem).toHaveBeenCalledWith('trip-bag', 'g-2', {
        bagId: 'bag-1',
      });
    });

    let failSession!: ReturnType<typeof result.current.beginBagDelete>;
    act(() => {
      failSession = result.current.beginBagDelete('bag-1');
    });
    await failSession.ready;
    await act(async () => {
      failSession.rejectDelete();
    });
    await waitFor(() => expect(mockGroupApi.get).toHaveBeenCalledTimes(2));
  });

  it('serializes rapid claimItem and packItem without clobbering optimistic bag state', async () => {
    const initial = makeCard();
    mockGroupApi.get.mockResolvedValueOnce(initial);

    let resolveClaim!: (item: GroupPackingItemDto) => void;
    const claimPromise = new Promise<GroupPackingItemDto>((resolve) => {
      resolveClaim = resolve;
    });
    const packedServerItem: GroupPackingItemDto = {
      ...initial.categories[0].items[1],
      broughtByUserId: 'u-me',
      broughtByDisplayName: 'Alex',
      isBroughtByMe: true,
      isPacked: true,
      bagId: 'bag-1',
    };

    mockGroupApi.patchItem
      .mockReturnValueOnce(claimPromise)
      .mockResolvedValueOnce(packedServerItem);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const { result } = renderHook(() => useGroupPacking('trip-serial'), {
      wrapper: makeWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.groupQuery.data).toEqual(initial));

    act(() => {
      result.current.claimItem('g-2');
      result.current.packItem('g-2', 'bag-1');
    });

    await waitFor(() => {
      const cached = queryClient.getQueryData<GroupPackingCardDto>(
        groupPackingQueryKey('trip-serial')
      );
      expect(cached?.categories[0].items[1]).toMatchObject({
        isBroughtByMe: true,
        isPacked: true,
        bagId: 'bag-1',
      });
    });

    expect(mockGroupApi.patchItem).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveClaim({
        ...initial.categories[0].items[1],
        broughtByUserId: 'u-me',
        broughtByDisplayName: 'Alex',
        isBroughtByMe: true,
        isPacked: false,
        bagId: null,
      });
    });

    await waitFor(() => expect(mockGroupApi.patchItem).toHaveBeenCalledTimes(2));
    const finalCard = queryClient.getQueryData<GroupPackingCardDto>(
      groupPackingQueryKey('trip-serial')
    );
    expect(finalCard?.categories[0].items[1]).toEqual(packedServerItem);
  });

  it('does not fetch when enabled is false', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    renderHook(() => useGroupPacking('trip-solo', { enabled: false }), {
      wrapper: makeWrapper(queryClient),
    });

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(mockGroupApi.get).not.toHaveBeenCalled();
  });

  it('supports addItem, renameItem, unpackItem, and handBackItem with server reconciliation', async () => {
    const initial = makeCard();
    mockGroupApi.get.mockResolvedValueOnce(initial);
    const addedItem: GroupPackingItemDto = {
      id: 'g-new',
      categoryId: 'gcat-1',
      name: 'Lantern',
      broughtByUserId: null,
      broughtByDisplayName: null,
      isBroughtByMe: false,
      isPacked: false,
      bagId: null,
      sortOrder: 2,
      canDelete: true,
    };
    mockGroupApi.putItem.mockResolvedValueOnce(addedItem);
    mockGroupApi.patchItem
      .mockResolvedValueOnce({ ...addedItem, name: 'LED lantern' })
      .mockResolvedValueOnce({
        ...initial.categories[0].items[0],
        bagId: null,
        isPacked: false,
      })
      .mockResolvedValueOnce({
        ...initial.categories[0].items[0],
        broughtByUserId: null,
        broughtByDisplayName: null,
        isBroughtByMe: false,
        isPacked: false,
        bagId: null,
        canDelete: true,
      });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const { result } = renderHook(() => useGroupPacking('trip-ops'), {
      wrapper: makeWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.groupQuery.data).toEqual(initial));

    act(() => {
      result.current.addItem('gcat-1', '  Lantern  ', 'g-new');
      result.current.renameItem('g-new', ' LED  lantern ');
      result.current.unpackItem('g-1');
      result.current.handBackItem('g-1');
    });

    await waitFor(() => expect(mockGroupApi.patchItem).toHaveBeenCalledTimes(3));
    expect(mockGroupApi.putItem).toHaveBeenCalledWith('trip-ops', 'g-new', {
      categoryId: 'gcat-1',
      name: 'Lantern',
    });
    expect(mockGroupApi.patchItem).toHaveBeenNthCalledWith(1, 'trip-ops', 'g-new', {
      name: 'LED lantern',
    });
    expect(mockGroupApi.patchItem).toHaveBeenNthCalledWith(2, 'trip-ops', 'g-1', {
      bagId: null,
    });
    expect(mockGroupApi.patchItem).toHaveBeenNthCalledWith(3, 'trip-ops', 'g-1', {
      broughtByMe: false,
    });

    const finalCard = queryClient.getQueryData<GroupPackingCardDto>(
      groupPackingQueryKey('trip-ops')
    );
    expect(
      finalCard?.categories[0].items.find((i) => i.id === 'g-new')?.name
    ).toBe('LED lantern');
    expect(
      finalCard?.categories[0].items.find((i) => i.id === 'g-1')
    ).toMatchObject({
      broughtByUserId: null,
      isBroughtByMe: false,
      isPacked: false,
      bagId: null,
    });
    expect(finalCard?.unclaimedCount).toBe(3);
  });

  it('handles rapid addItem -> deleteItem and Undo using queued optimistic state', async () => {
    const initial = makeCard();
    const addedItem: GroupPackingItemDto = {
      id: 'g-rapid',
      categoryId: 'gcat-1',
      name: 'Matches',
      broughtByUserId: null,
      broughtByDisplayName: null,
      isBroughtByMe: false,
      isPacked: false,
      bagId: null,
      sortOrder: 2,
      canDelete: true,
    };
    mockGroupApi.get.mockResolvedValueOnce(initial);
    mockGroupApi.putItem
      .mockResolvedValueOnce(addedItem)
      .mockResolvedValueOnce(addedItem);
    mockGroupApi.deleteItem.mockResolvedValueOnce(undefined);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    let hookApi!: ReturnType<typeof useGroupPacking>;
    function Harness() {
      hookApi = useGroupPacking('trip-rapid-add-del');
      return (
        <div>
          {hookApi.groupQuery.data?.categories[0]?.items
            .map((i) => i.id)
            .join(',')}
        </div>
      );
    }

    render(<Harness />, { wrapper: makeWrapper(queryClient) });
    await waitFor(() => expect(screen.getByText('g-1,g-2')).toBeInTheDocument());

    act(() => {
      hookApi.addItem('gcat-1', 'Matches', 'g-rapid');
      hookApi.deleteItem('g-rapid');
    });

    await waitFor(() => {
      expect(mockGroupApi.putItem).toHaveBeenCalledWith(
        'trip-rapid-add-del',
        'g-rapid',
        { categoryId: 'gcat-1', name: 'Matches' }
      );
      expect(mockGroupApi.deleteItem).toHaveBeenCalledWith(
        'trip-rapid-add-del',
        'g-rapid'
      );
    });

    const undoBtn = await screen.findByRole('button', { name: 'Undo' });
    fireEvent.click(undoBtn);

    await waitFor(() =>
      expect(screen.getByText('g-1,g-2,g-rapid')).toBeInTheDocument()
    );
    expect(mockGroupApi.putItem).toHaveBeenNthCalledWith(
      2,
      'trip-rapid-add-del',
      'g-rapid',
      { categoryId: 'gcat-1', name: 'Matches', insertAtIndex: 2 }
    );
  });

  it('handles rapid claimItem -> packItem -> deleteItem and Undo restores claimed + packed state', async () => {
    const initial = makeCard();
    const claimedItem: GroupPackingItemDto = {
      ...initial.categories[0].items[1],
      broughtByUserId: 'u-me',
      broughtByDisplayName: 'Alex',
      isBroughtByMe: true,
      isPacked: false,
      bagId: null,
    };
    const packedItem: GroupPackingItemDto = {
      ...claimedItem,
      isPacked: true,
      bagId: 'bag-1',
    };
    mockGroupApi.get.mockResolvedValueOnce(initial);
    mockGroupApi.patchItem
      .mockResolvedValueOnce(claimedItem)
      .mockResolvedValueOnce(packedItem)
      .mockResolvedValueOnce(packedItem);
    mockGroupApi.deleteItem.mockResolvedValueOnce(undefined);
    mockGroupApi.putItem.mockResolvedValueOnce({
      ...initial.categories[0].items[1],
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const personalList: PackingListDto = {
      id: 'list-1',
      bags: [{ id: 'bag-1', name: 'Suitcase', sortOrder: 0 }],
      categories: [],
      packedCount: 0,
      totalCount: 0,
    };
    queryClient.setQueryData(packingQueryKey('trip-rapid-chain'), personalList);

    let hookApi!: ReturnType<typeof useGroupPacking>;
    function Harness() {
      hookApi = useGroupPacking('trip-rapid-chain');
      return (
        <div>
          {hookApi.groupQuery.data?.categories[0]?.items
            .map((i) => `${i.id}:${i.isBroughtByMe ? 'me' : 'no'}:${i.bagId ?? 'none'}`)
            .join(',')}
        </div>
      );
    }

    render(<Harness />, { wrapper: makeWrapper(queryClient) });
    await waitFor(() =>
      expect(screen.getByText('g-1:me:bag-1,g-2:no:none')).toBeInTheDocument()
    );

    act(() => {
      hookApi.claimItem('g-2');
      hookApi.packItem('g-2', 'bag-1');
      hookApi.deleteItem('g-2');
    });

    await waitFor(() =>
      expect(mockGroupApi.deleteItem).toHaveBeenCalledWith(
        'trip-rapid-chain',
        'g-2'
      )
    );

    const undoBtn = await screen.findByRole('button', { name: 'Undo' });
    fireEvent.click(undoBtn);

    await waitFor(() =>
      expect(screen.getByText('g-1:me:bag-1,g-2:me:bag-1')).toBeInTheDocument()
    );
    expect(mockGroupApi.patchItem).toHaveBeenLastCalledWith(
      'trip-rapid-chain',
      'g-2',
      { broughtByMe: true, bagId: 'bag-1' }
    );
  });

  it('skips follow-up packItem after claimItem 409 Conflict and rolls back to pre-batch baseline', async () => {
    const initial = makeCard();
    let resolveRefetch!: (card: GroupPackingCardDto) => void;
    const refetchPromise = new Promise<GroupPackingCardDto>((resolve) => {
      resolveRefetch = resolve;
    });
    const afterRefetch: GroupPackingCardDto = {
      ...initial,
      categories: [
        {
          ...initial.categories[0],
          items: [
            initial.categories[0].items[0],
            {
              ...initial.categories[0].items[1],
              broughtByUserId: 'u-other',
              broughtByDisplayName: 'Sam',
              isBroughtByMe: false,
            },
          ],
          unclaimedCount: 0,
        },
      ],
      unclaimedCount: 0,
    };

    mockGroupApi.get
      .mockResolvedValueOnce(initial)
      .mockReturnValueOnce(refetchPromise);
    mockGroupApi.patchItem.mockRejectedValueOnce(
      new ApiError(409, 'This item is already being brought by another member.')
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    let hookApi!: ReturnType<typeof useGroupPacking>;
    function Harness() {
      hookApi = useGroupPacking('trip-409-skip');
      const g2 = hookApi.groupQuery.data?.categories[0]?.items[1];
      return (
        <div>
          {g2
            ? `${g2.broughtByDisplayName ?? 'nobody'}:${g2.bagId ?? 'none'}`
            : 'loading'}
        </div>
      );
    }

    render(<Harness />, { wrapper: makeWrapper(queryClient) });
    await waitFor(() => expect(screen.getByText('nobody:none')).toBeInTheDocument());

    act(() => {
      hookApi.claimItem('g-2');
      hookApi.packItem('g-2', 'bag-1');
    });

    await waitFor(() => expect(mockGroupApi.get).toHaveBeenCalledTimes(2));
    expect(mockGroupApi.patchItem).toHaveBeenCalledTimes(1);
    expect(mockGroupApi.patchItem).toHaveBeenCalledWith('trip-409-skip', 'g-2', {
      broughtByMe: true,
    });

    expect(screen.getByText('nobody:none')).toBeInTheDocument();
    expect(
      screen.getAllByText('This item is already being brought by another member.')
    ).toHaveLength(1);

    await act(async () => {
      resolveRefetch(afterRefetch);
    });
    await waitFor(() => expect(screen.getByText('Sam:none')).toBeInTheDocument());
  });

  it('keeps canDelete true optimistically on handBackItem when canDeleteAny is true', async () => {
    const initial = makeCard();
    mockGroupApi.get.mockResolvedValueOnce(initial);
    let resolveHandBack!: (item: GroupPackingItemDto) => void;
    mockGroupApi.patchItem.mockReturnValueOnce(
      new Promise<GroupPackingItemDto>((resolve) => {
        resolveHandBack = resolve;
      })
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const { result } = renderHook(
      () => useGroupPacking('trip-owner-handback', { canDeleteAny: true }),
      { wrapper: makeWrapper(queryClient) }
    );

    await waitFor(() => expect(result.current.groupQuery.data).toEqual(initial));

    act(() => {
      result.current.handBackItem('g-1');
    });

    await waitFor(() => {
      const cached = queryClient.getQueryData<GroupPackingCardDto>(
        groupPackingQueryKey('trip-owner-handback')
      );
      expect(cached?.categories[0].items[0]).toMatchObject({
        id: 'g-1',
        broughtByUserId: null,
        isBroughtByMe: false,
        canDelete: true,
      });
    });

    await act(async () => {
      resolveHandBack({
        ...initial.categories[0].items[0],
        broughtByUserId: null,
        broughtByDisplayName: null,
        isBroughtByMe: false,
        isPacked: false,
        bagId: null,
        canDelete: true,
      });
    });
  });

  it('awaits in-flight personal item save before firing shareCategory POST and avoids clobbering newer personal edits', async () => {
    const tripId = 'trip-share-order';
    const initialGroup = makeCard();
    const initialPersonal: PackingListDto = {
      id: 'list-1',
      bags: [{ id: 'bag-1', name: 'Suitcase', sortOrder: 0 }],
      categories: [
        {
          id: 'cat-1',
          name: 'Clothes',
          sortOrder: 0,
          items: [
            {
              id: 'item-1',
              categoryId: 'cat-1',
              name: 'Jacket',
              bagId: null,
              sortOrder: 0,
            },
          ],
        },
        {
          id: 'cat-2',
          name: 'Tech',
          sortOrder: 1,
          items: [],
        },
      ],
      packedCount: 0,
      totalCount: 1,
    };

    let resolveFirstPutItem!: (value: unknown) => void;
    let resolveSecondPutItem!: (value: unknown) => void;
    let resolveShare!: (value: PackingShareToggleResponse) => void;

    mockPersonalApi.get.mockResolvedValue(initialPersonal);
    mockGroupApi.get.mockResolvedValue(initialGroup);
    mockPersonalApi.putItem
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveFirstPutItem = resolve;
        })
      )
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveSecondPutItem = resolve;
        })
      );
    mockShareCategory.mockReturnValueOnce(
      new Promise<PackingShareToggleResponse>((resolve) => {
        resolveShare = resolve;
      })
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const { result } = renderHook(
      () => ({
        personal: usePackingList(tripId),
        group: useGroupPacking(tripId),
      }),
      { wrapper: makeWrapper(queryClient) }
    );

    await waitFor(() => {
      expect(result.current.personal.list).toEqual(initialPersonal);
      expect(result.current.group.card).toEqual(initialGroup);
    });

    let sharePromise!: Promise<PackingShareToggleResponse | undefined>;
    act(() => {
      result.current.personal.run({
        type: 'putItem',
        id: 'item-new',
        categoryId: 'cat-1',
        name: 'Headlamp',
      });
      sharePromise = result.current.group.sharePersonalCategory('cat-1');
    });

    await waitFor(() => expect(mockPersonalApi.putItem).toHaveBeenCalledTimes(1));
    expect(mockShareCategory).not.toHaveBeenCalled();
    expect(result.current.group.sharingCategoryIds.has('cat-1')).toBe(true);

    await act(async () => {
      resolveFirstPutItem({
        id: 'item-new',
        categoryId: 'cat-1',
        name: 'Headlamp',
        bagId: null,
        sortOrder: 1,
      });
    });

    await waitFor(() =>
      expect(mockShareCategory).toHaveBeenCalledWith(tripId, 'cat-1')
    );

    // Queue a newer personal edit while shareCategory POST is still in-flight
    act(() => {
      result.current.personal.run({
        type: 'putItem',
        id: 'item-tech-new',
        categoryId: 'cat-2',
        name: 'Power bank',
      });
    });

    const stalePersonalFromShare: PackingListDto = {
      ...initialPersonal,
      categories: [initialPersonal.categories[1]],
      totalCount: 0,
    };
    const nextGroup: GroupPackingCardDto = {
      ...initialGroup,
      categories: [
        ...initialGroup.categories,
        {
          id: 'cat-1',
          name: 'Clothes',
          sortOrder: 1,
          unclaimedCount: 2,
          canDelete: true,
          items: [],
        },
      ],
      unclaimedCount: 3,
    };

    await act(async () => {
      resolveShare({ list: stalePersonalFromShare, group: nextGroup });
      await sharePromise;
    });

    // Newer optimistic personal edit in cat-2 must NOT be clobbered by stale share response
    const personalCached = queryClient.getQueryData<PackingListDto>(
      packingQueryKey(tripId)
    );
    expect(
      personalCached?.categories
        .find((c) => c.id === 'cat-2')
        ?.items.some((i) => i.id === 'item-tech-new')
    ).toBe(true);
    expect(result.current.group.sharingCategoryIds.has('cat-1')).toBe(false);

    await act(async () => {
      resolveSecondPutItem({
        id: 'item-tech-new',
        categoryId: 'cat-2',
        name: 'Power bank',
        bagId: null,
        sortOrder: 0,
      });
    });

    // Personal queue drains and syncs because markPersonalPackingNeedsSync was called
    await waitFor(() =>
      expect(mockPersonalApi.get).toHaveBeenCalledTimes(2)
    );
  });

  it('ignores duplicate sharePersonalCategory and unshareGroupCategory calls while in-flight', async () => {
    const tripId = 'trip-double-share';
    const initialGroup = makeCard();
    const initialPersonal: PackingListDto = {
      id: 'list-1',
      bags: [{ id: 'bag-1', name: 'Suitcase', sortOrder: 0 }],
      categories: [
        { id: 'cat-1', name: 'Clothes', sortOrder: 0, items: [] },
      ],
      packedCount: 0,
      totalCount: 0,
    };

    let resolveShare!: (value: PackingShareToggleResponse) => void;
    let resolveUnshare!: (value: PackingShareToggleResponse) => void;
    mockGroupApi.get.mockResolvedValueOnce(initialGroup);
    mockShareCategory.mockReturnValueOnce(
      new Promise<PackingShareToggleResponse>((resolve) => {
        resolveShare = resolve;
      })
    );
    mockGroupApi.unshareCategory.mockReturnValueOnce(
      new Promise<PackingShareToggleResponse>((resolve) => {
        resolveUnshare = resolve;
      })
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(packingQueryKey(tripId), initialPersonal);

    const { result } = renderHook(() => useGroupPacking(tripId), {
      wrapper: makeWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.card).toEqual(initialGroup));

    let firstShare!: Promise<PackingShareToggleResponse | undefined>;
    let secondShare!: Promise<PackingShareToggleResponse | undefined>;
    act(() => {
      firstShare = result.current.sharePersonalCategory('cat-1');
      secondShare = result.current.sharePersonalCategory('cat-1');
    });

    expect(await secondShare).toBeUndefined();
    expect(result.current.sharingCategoryIds.has('cat-1')).toBe(true);
    await waitFor(() => expect(mockShareCategory).toHaveBeenCalledTimes(1));

    await act(async () => {
      resolveShare({ list: initialPersonal, group: initialGroup });
      await firstShare;
    });
    expect(result.current.sharingCategoryIds.has('cat-1')).toBe(false);

    let firstUnshare!: Promise<PackingShareToggleResponse | undefined>;
    let secondUnshare!: Promise<PackingShareToggleResponse | undefined>;
    act(() => {
      firstUnshare = result.current.unshareGroupCategory('gcat-1');
      secondUnshare = result.current.unshareGroupCategory('gcat-1');
    });

    expect(await secondUnshare).toBeUndefined();
    expect(result.current.sharingCategoryIds.has('gcat-1')).toBe(true);
    await waitFor(() =>
      expect(mockGroupApi.unshareCategory).toHaveBeenCalledTimes(1)
    );

    await act(async () => {
      resolveUnshare({ list: initialPersonal, group: initialGroup });
      await firstUnshare;
    });
    expect(result.current.sharingCategoryIds.has('gcat-1')).toBe(false);
  });

  it('merges server category metadata without losing a queued addItem', async () => {
    const tripId = 'trip-cat-then-item';
    const initial = makeCard();
    let resolvePutCat!: (cat: GroupPackingCategoryDto) => void;
    let resolvePutItem!: (item: GroupPackingItemDto) => void;

    mockGroupApi.get.mockResolvedValueOnce(initial);
    mockGroupApi.putCategory.mockReturnValueOnce(
      new Promise<GroupPackingCategoryDto>((resolve) => {
        resolvePutCat = resolve;
      })
    );
    mockGroupApi.putItem.mockReturnValueOnce(
      new Promise<GroupPackingItemDto>((resolve) => {
        resolvePutItem = resolve;
      })
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const { result } = renderHook(() => useGroupPacking(tripId), {
      wrapper: makeWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.card).toEqual(initial));

    act(() => {
      result.current.addCategory('Kitchen', 'c-new');
      result.current.addItem('c-new', 'Stove', 'i-new');
    });

    await waitFor(() => expect(mockGroupApi.putCategory).toHaveBeenCalledTimes(1));

    await act(async () => {
      resolvePutCat({
        id: 'c-new',
        name: 'Kitchen',
        sortOrder: 5,
        unclaimedCount: 0,
        canDelete: false,
        items: [],
      });
    });

    // While putItem is still pending, category metadata must already be merged and i-new preserved
    await waitFor(() => {
      const cached = queryClient.getQueryData<GroupPackingCardDto>(
        groupPackingQueryKey(tripId)
      );
      const kitchen = cached?.categories.find((c) => c.id === 'c-new');
      expect(kitchen).toMatchObject({
        id: 'c-new',
        sortOrder: 5,
        canDelete: false,
      });
      expect(kitchen?.items.map((i) => i.id)).toEqual(['i-new']);
    });

    await act(async () => {
      resolvePutItem({
        id: 'i-new',
        categoryId: 'c-new',
        name: 'Stove',
        broughtByUserId: null,
        broughtByDisplayName: null,
        isBroughtByMe: false,
        isPacked: false,
        bagId: null,
        sortOrder: 0,
        canDelete: true,
      });
    });

    await waitFor(() => {
      const cached = queryClient.getQueryData<GroupPackingCardDto>(
        groupPackingQueryKey(tripId)
      );
      const kitchen = cached?.categories.find((c) => c.id === 'c-new');
      expect(kitchen?.canDelete).toBe(false);
      expect(kitchen?.sortOrder).toBe(5);
      expect(kitchen?.items.map((i) => i.id)).toEqual(['i-new']);
    });
  });

  it('forwards queued addItem to canonical server category ID on duplicate-name remap and notifies callback', async () => {
    const tripId = 'trip-cat-remap';
    const initial = makeCard();
    const onCategoryIdRemapped = vi.fn();
    let resolvePutCat!: (cat: GroupPackingCategoryDto) => void;

    mockGroupApi.get.mockResolvedValueOnce(initial);
    mockGroupApi.putCategory.mockReturnValueOnce(
      new Promise<GroupPackingCategoryDto>((resolve) => {
        resolvePutCat = resolve;
      })
    );
    mockGroupApi.putItem.mockResolvedValueOnce({
      id: 'i-remap',
      categoryId: 'gcat-1',
      name: 'Lantern',
      broughtByUserId: null,
      broughtByDisplayName: null,
      isBroughtByMe: false,
      isPacked: false,
      bagId: null,
      sortOrder: 2,
      canDelete: true,
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const { result } = renderHook(
      () => useGroupPacking(tripId, { onCategoryIdRemapped }),
      { wrapper: makeWrapper(queryClient) }
    );

    await waitFor(() => expect(result.current.card).toEqual(initial));

    act(() => {
      result.current.addCategory('Camping gear', 'c-dup');
      result.current.addItem('c-dup', 'Lantern', 'i-remap');
    });

    await waitFor(() => expect(mockGroupApi.putCategory).toHaveBeenCalledTimes(1));

    await act(async () => {
      resolvePutCat({
        id: 'gcat-1',
        name: 'Camping gear',
        sortOrder: 0,
        unclaimedCount: 1,
        canDelete: true,
        items: [],
      });
    });

    await waitFor(() =>
      expect(mockGroupApi.putItem).toHaveBeenCalledWith(tripId, 'i-remap', {
        categoryId: 'gcat-1',
        name: 'Lantern',
      })
    );
    expect(onCategoryIdRemapped).toHaveBeenCalledWith('c-dup', 'gcat-1');

    const cached = queryClient.getQueryData<GroupPackingCardDto>(
      groupPackingQueryKey(tripId)
    );
    expect(cached?.categories.map((c) => c.id)).toEqual(['gcat-1']);
    expect(cached?.categories[0].items.map((i) => i.id)).toEqual([
      'g-1',
      'g-2',
      'i-remap',
    ]);
  });

  it('short-circuits queued addItem when putCategory fails without firing a 404 or duplicate toast', async () => {
    const tripId = 'trip-cat-fail-skip';
    const initial = makeCard();
    mockGroupApi.get
      .mockResolvedValueOnce(initial)
      .mockResolvedValueOnce(initial);
    mockGroupApi.putCategory.mockRejectedValueOnce(
      new ApiError(500, 'Category save failed')
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    let hookApi!: ReturnType<typeof useGroupPacking>;
    function Harness() {
      hookApi = useGroupPacking(tripId);
      return (
        <div>
          {hookApi.card?.categories.map((c) => c.id).join(',') ?? 'loading'}
        </div>
      );
    }

    render(<Harness />, { wrapper: makeWrapper(queryClient) });
    await waitFor(() => expect(screen.getByText('gcat-1')).toBeInTheDocument());

    act(() => {
      hookApi.addCategory('Broken', 'c-fail');
      hookApi.addItem('c-fail', 'Stove', 'i-fail');
    });

    await waitFor(() => expect(mockGroupApi.get).toHaveBeenCalledTimes(2));
    expect(mockGroupApi.putCategory).toHaveBeenCalledTimes(1);
    expect(mockGroupApi.putItem).not.toHaveBeenCalled();
    expect(screen.getAllByText('Category save failed')).toHaveLength(1);
    expect(screen.getByText('gcat-1')).toBeInTheDocument();
  });

  it('uses restoredCategory.id for putItem during deleteCategory Undo when server remaps the category', async () => {
    const tripId = 'trip-undo-cat-remap';
    const initial = makeCard();
    const recreatedCat: GroupPackingCategoryDto = {
      id: 'gcat-recreated',
      name: 'Camping gear',
      sortOrder: 0,
      unclaimedCount: 0,
      canDelete: true,
      items: [],
    };
    mockGroupApi.get.mockResolvedValueOnce(initial);
    mockGroupApi.deleteCategory.mockResolvedValueOnce(undefined);
    mockGroupApi.putCategory.mockResolvedValueOnce(recreatedCat);
    mockGroupApi.putItem
      .mockResolvedValueOnce({
        ...initial.categories[0].items[0],
        categoryId: 'gcat-recreated',
        broughtByUserId: null,
        broughtByDisplayName: null,
        isBroughtByMe: false,
        isPacked: false,
        bagId: null,
      })
      .mockResolvedValueOnce({
        ...initial.categories[0].items[1],
        categoryId: 'gcat-recreated',
      });
    mockGroupApi.patchItem.mockResolvedValueOnce({
      ...initial.categories[0].items[0],
      categoryId: 'gcat-recreated',
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const personalList: PackingListDto = {
      id: 'list-1',
      bags: [{ id: 'bag-1', name: 'Suitcase', sortOrder: 0 }],
      categories: [],
      packedCount: 0,
      totalCount: 0,
    };
    queryClient.setQueryData(packingQueryKey(tripId), personalList);

    let hookApi!: ReturnType<typeof useGroupPacking>;
    function Harness() {
      hookApi = useGroupPacking(tripId);
      return (
        <div>
          {hookApi.card?.categories
            .map((c) => `${c.id}:${c.items.map((i) => i.id).join('+')}`)
            .join(',') || 'empty'}
        </div>
      );
    }

    render(<Harness />, { wrapper: makeWrapper(queryClient) });
    await waitFor(() =>
      expect(screen.getByText('gcat-1:g-1+g-2')).toBeInTheDocument()
    );

    act(() => {
      hookApi.deleteCategory('gcat-1');
    });

    await waitFor(() =>
      expect(mockGroupApi.deleteCategory).toHaveBeenCalledWith(tripId, 'gcat-1')
    );

    const undoBtn = await screen.findByRole('button', { name: 'Undo' });
    fireEvent.click(undoBtn);

    await waitFor(() =>
      expect(screen.getByText('gcat-recreated:g-1+g-2')).toBeInTheDocument()
    );
    expect(mockGroupApi.putItem).toHaveBeenNthCalledWith(1, tripId, 'g-1', {
      categoryId: 'gcat-recreated',
      name: 'Tent',
      insertAtIndex: 0,
    });
    expect(mockGroupApi.putItem).toHaveBeenNthCalledWith(2, tripId, 'g-2', {
      categoryId: 'gcat-recreated',
      name: 'First-aid kit',
      insertAtIndex: 1,
    });
  });
});
