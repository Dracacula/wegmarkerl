import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import '@/i18n';
import i18n from '@/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { ToastProvider } from '@/components/ui';
import { TripLayout } from '@/components/layout/TripLayout';
import { BottomNav } from '@/components/layout/Shell';
import type { GroupPackingCardDto, PackingListDto } from '@/lib/types';
import { ApiError } from '@/lib/api';
import { allGroupItems, applyGroupOp } from './groupPackingModel';
import { applyOp } from './packingModel';
import { PackingPanel } from './PackingPanel';

let mockOnline = true;
const mockOffline = vi.hoisted(() => ({
  cachePackingForOffline: vi.fn(async () => {}),
  getCachedPacking: vi.fn(async (): Promise<PackingListDto | null> => null),
  cacheGroupPackingForOffline: vi.fn(async () => {}),
  getCachedGroupPacking: vi.fn(async (): Promise<GroupPackingCardDto | null> => null),
}));

vi.mock('@/lib/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/connection')>()),
  useCanReachTrips: () => mockOnline,
}));

vi.mock('@/lib/offline', () => ({
  cachePackingForOffline: mockOffline.cachePackingForOffline,
  getCachedPacking: mockOffline.getCachedPacking,
  cacheGroupPackingForOffline: mockOffline.cacheGroupPackingForOffline,
  getCachedGroupPacking: mockOffline.getCachedGroupPacking,
}));

const mockPackingApi = vi.hoisted(() => ({
  get: vi.fn(),
  putCategory: vi.fn(),
  packCategory: vi.fn(),
  deleteCategory: vi.fn(),
  shareCategory: vi.fn(),
  putItem: vi.fn(),
  patchItem: vi.fn(),
  deleteItem: vi.fn(),
  putBag: vi.fn(),
  deleteBag: vi.fn(),
  sources: vi.fn(),
  preview: vi.fn(),
  importList: vi.fn(),
  undoImport: vi.fn(),
  saveAs: vi.fn(),
  savedLists: vi.fn(),
  renameSavedList: vi.fn(),
  deleteSavedList: vi.fn(),
  group: {
    get: vi.fn(),
    putCategory: vi.fn(),
    deleteCategory: vi.fn(),
    unshareCategory: vi.fn(),
    putItem: vi.fn(),
    patchItem: vi.fn(),
    deleteItem: vi.fn(),
  },
}));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      packing: mockPackingApi,
    },
  };
});

function createInitialList(): PackingListDto {
  return {
    id: 'list-1',
    bags: [{ id: 'bag-1', name: 'Suitcase', sortOrder: 0 }],
    categories: [
      {
        id: 'cat-1',
        name: 'Clothes',
        sortOrder: 0,
        items: [
          { id: 'item-1', categoryId: 'cat-1', name: 'Rain jacket', bagId: null, sortOrder: 0 },
          { id: 'item-2', categoryId: 'cat-1', name: 'Wool socks', bagId: 'bag-1', sortOrder: 1 },
          { id: 'item-3', categoryId: 'cat-1', name: 'T-shirt', bagId: null, sortOrder: 2 },
        ],
      },
      {
        id: 'cat-2',
        name: 'Tech',
        sortOrder: 1,
        items: [
          { id: 'item-4', categoryId: 'cat-2', name: 'Phone charger', bagId: null, sortOrder: 0 },
        ],
      },
    ],
    packedCount: 1,
    totalCount: 4,
  };
}

function createInitialGroupCard(): GroupPackingCardDto {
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
            name: 'Camping stove',
            broughtByUserId: null,
            broughtByDisplayName: null,
            isBroughtByMe: false,
            isPacked: false,
            bagId: null,
            sortOrder: 0,
            canDelete: true,
          },
          {
            id: 'g-2',
            categoryId: 'gcat-1',
            name: 'Tent',
            broughtByUserId: 'user-1',
            broughtByDisplayName: 'Alex',
            isBroughtByMe: true,
            isPacked: true,
            bagId: 'bag-1',
            sortOrder: 1,
            canDelete: true,
          },
          {
            id: 'g-3',
            categoryId: 'gcat-1',
            name: 'First-aid kit',
            broughtByUserId: 'user-1',
            broughtByDisplayName: 'Alex',
            isBroughtByMe: true,
            isPacked: false,
            bagId: null,
            sortOrder: 2,
            canDelete: true,
          },
          {
            id: 'g-4',
            categoryId: 'gcat-1',
            name: 'Lantern',
            broughtByUserId: 'user-2',
            broughtByDisplayName: 'Samira',
            isBroughtByMe: false,
            isPacked: true,
            bagId: null,
            sortOrder: 3,
            canDelete: false,
          },
        ],
      },
    ],
    unclaimedCount: 1,
    memberCount: 2,
  };
}

let serverList: PackingListDto;
let serverGroup: GroupPackingCardDto;

function setupDefaultApiMocks() {
  serverList = createInitialList();
  serverGroup = createInitialGroupCard();

  mockPackingApi.group.get.mockImplementation(async () =>
    structuredClone(serverGroup)
  );
  mockPackingApi.group.putCategory.mockImplementation(
    async (_tripId: string, categoryId: string, name: string) => {
      serverGroup = applyGroupOp(serverGroup, {
        type: 'putCategory',
        id: categoryId,
        name,
      });
      return structuredClone(
        serverGroup.categories.find((c) => c.id === categoryId)!
      );
    }
  );
  mockPackingApi.group.deleteCategory.mockImplementation(
    async (_tripId: string, categoryId: string) => {
      serverGroup = applyGroupOp(serverGroup, {
        type: 'deleteCategory',
        id: categoryId,
      });
    }
  );
  mockPackingApi.shareCategory.mockImplementation(
    async (_tripId: string, categoryId: string) => {
      const personalCat = serverList.categories.find((c) => c.id === categoryId);
      if (personalCat) {
        serverList = applyOp(serverList, { type: 'deleteCategory', id: categoryId });
        serverGroup = applyGroupOp(serverGroup, {
          type: 'putCategory',
          id: personalCat.id,
          name: personalCat.name,
        });
        for (const item of personalCat.items) {
          serverGroup = applyGroupOp(serverGroup, {
            type: 'putItem',
            id: item.id,
            categoryId: personalCat.id,
            name: item.name,
            currentUserId: 'user-1',
            currentUserDisplayName: 'Alex',
          });
          if (item.bagId) {
            serverGroup = applyGroupOp(serverGroup, {
              type: 'claimItem',
              id: item.id,
              currentUserId: 'user-1',
              currentUserDisplayName: 'Alex',
            });
            serverGroup = applyGroupOp(serverGroup, {
              type: 'setBag',
              id: item.id,
              bagId: item.bagId,
            });
          }
        }
      }
      return {
        list: structuredClone(serverList),
        group: structuredClone(serverGroup),
      };
    }
  );
  mockPackingApi.group.unshareCategory.mockImplementation(
    async (_tripId: string, categoryId: string) => {
      const groupCat = serverGroup.categories.find((c) => c.id === categoryId);
      if (groupCat) {
        serverGroup = applyGroupOp(serverGroup, {
          type: 'deleteCategory',
          id: categoryId,
        });
        serverList = applyOp(serverList, {
          type: 'putCategory',
          id: groupCat.id,
          name: groupCat.name,
        });
        for (const item of groupCat.items) {
          serverList = applyOp(serverList, {
            type: 'putItem',
            id: item.id,
            categoryId: groupCat.id,
            name: item.name,
            bagId: item.isBroughtByMe ? item.bagId : null,
          });
        }
      }
      return {
        list: structuredClone(serverList),
        group: structuredClone(serverGroup),
      };
    }
  );
  mockPackingApi.group.putItem.mockImplementation(
    async (_tripId: string, id: string, body) => {
      serverGroup = applyGroupOp(serverGroup, {
        type: 'putItem',
        id,
        categoryId: body.categoryId,
        name: body.name,
        insertAtIndex: body.insertAtIndex ?? undefined,
        currentUserId: 'user-1',
        currentUserDisplayName: 'Alex',
      });
      return structuredClone(allGroupItems(serverGroup).find((i) => i.id === id)!);
    }
  );
  mockPackingApi.group.patchItem.mockImplementation(
    async (_tripId: string, id: string, body) => {
      if (body.name !== undefined) {
        serverGroup = applyGroupOp(serverGroup, {
          type: 'renameItem',
          id,
          name: body.name,
        });
      }
      if (body.broughtByMe === true) {
        serverGroup = applyGroupOp(serverGroup, {
          type: 'claimItem',
          id,
          currentUserId: 'user-1',
          currentUserDisplayName: 'Alex',
        });
      } else if (body.broughtByMe === false) {
        serverGroup = applyGroupOp(serverGroup, {
          type: 'handBackItem',
          id,
          canStillDelete: true,
        });
      }
      if ('bagId' in body) {
        serverGroup = applyGroupOp(serverGroup, {
          type: 'setBag',
          id,
          bagId: body.bagId ?? null,
        });
      }
      return structuredClone(allGroupItems(serverGroup).find((i) => i.id === id)!);
    }
  );
  mockPackingApi.group.deleteItem.mockImplementation(
    async (_tripId: string, id: string) => {
      serverGroup = applyGroupOp(serverGroup, { type: 'deleteItem', id });
    }
  );

  mockPackingApi.get.mockImplementation(async () => structuredClone(serverList));
  mockPackingApi.putCategory.mockImplementation(async (_tripId: string, id: string, name: string) => {
    serverList = applyOp(serverList, { type: 'putCategory', id, name });
    const cat = serverList.categories.find((c) => c.id === id) ?? serverList.categories[0];
    return structuredClone(cat);
  });
  mockPackingApi.packCategory.mockImplementation(
    async (_tripId: string, id: string, bagId: string | null) => {
      serverList = applyOp(serverList, { type: 'packCategory', id, bagId });
      return structuredClone(serverList.categories.find((c) => c.id === id)!);
    }
  );
  mockPackingApi.deleteCategory.mockImplementation(async (_tripId: string, id: string) => {
    serverList = applyOp(serverList, { type: 'deleteCategory', id });
  });
  mockPackingApi.putItem.mockImplementation(async (_tripId: string, id: string, body) => {
    serverList = applyOp(serverList, {
      type: 'putItem',
      id,
      categoryId: body.categoryId,
      name: body.name,
      insertAtIndex: body.insertAtIndex ?? undefined,
      bagId: body.bagId,
    });
    const cat = serverList.categories.find((c) => c.id === body.categoryId)!;
    return structuredClone(cat.items.find((i) => i.id === id)!);
  });
  mockPackingApi.patchItem.mockImplementation(async (_tripId: string, id: string, body) => {
    serverList = applyOp(serverList, {
      type: 'patchItem',
      id,
      ...body,
    });
    for (const c of serverList.categories) {
      const found = c.items.find((i) => i.id === id);
      if (found) return structuredClone(found);
    }
    throw new ApiError(404, 'Not found');
  });
  mockPackingApi.deleteItem.mockImplementation(async (_tripId: string, id: string) => {
    serverList = applyOp(serverList, { type: 'deleteItem', id });
  });
  mockPackingApi.putBag.mockImplementation(async (_tripId: string, id: string, name: string) => {
    serverList = applyOp(serverList, { type: 'putBag', id, name });
    return structuredClone(serverList.bags.find((b) => b.id === id)!);
  });
  mockPackingApi.deleteBag.mockImplementation(async (_tripId: string, id: string) => {
    serverList = applyOp(serverList, { type: 'deleteBag', id });
    serverGroup = applyGroupOp(serverGroup, { type: 'clearBag', bagId: id });
  });
  mockPackingApi.importList.mockImplementation(async (_tripId: string, body) => {
    const addedItemIds: string[] = [];
    const createdCategoryIds: string[] = [];
    for (const cat of body.categories) {
      if (!serverList.categories.some((c) => c.id === cat.id)) {
        const nextCat = {
          id: cat.id,
          name: cat.name,
          sortOrder: cat.insertAtIndex ?? serverList.categories.length,
          items: cat.items.map((item: { id: string; name: string; bagId?: string | null }, idx: number) => {
            addedItemIds.push(item.id);
            return {
              id: item.id,
              categoryId: cat.id,
              name: item.name,
              bagId: item.bagId ?? null,
              sortOrder: idx,
            };
          }),
        };
        const cats = [...serverList.categories];
        const idx = cat.insertAtIndex ?? cats.length;
        cats.splice(idx, 0, nextCat);
        serverList = {
          ...serverList,
          categories: cats,
        };
        createdCategoryIds.push(cat.id);
      }
    }
    let totalCount = 0;
    let packedCount = 0;
    for (const c of serverList.categories) {
      for (const item of c.items) {
        totalCount += 1;
        if (item.bagId) packedCount += 1;
      }
    }
    serverList = { ...serverList, totalCount, packedCount };
    return {
      list: structuredClone(serverList),
      addedItemIds,
      createdCategoryIds,
    };
  });
}

function renderPanel(memberCount?: number) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  return {
    ...render(
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <ToastProvider>
            <MemoryRouter>
              <PackingPanel
                tripId="trip-1"
                tripTitle="Japan in spring"
                memberCount={memberCount}
              />
            </MemoryRouter>
          </ToastProvider>
        </ThemeProvider>
      </QueryClientProvider>
    ),
    queryClient,
  };
}

describe('PackingPanel', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
    mockOnline = true;
    vi.clearAllMocks();
    mockOffline.cachePackingForOffline.mockResolvedValue(undefined);
    mockOffline.getCachedPacking.mockResolvedValue(null);
    mockOffline.cacheGroupPackingForOffline.mockResolvedValue(undefined);
    mockOffline.getCachedGroupPacking.mockResolvedValue(null);
    setupDefaultApiMocks();
  });

  it('shows categories with counts, hides packed things, and reveals them with Show packed', async () => {
    renderPanel();

    expect(await screen.findByText('Clothes')).toBeInTheDocument();
    expect(screen.getByText('1 of 3')).toBeInTheDocument();
    expect(screen.getByText('0 of 1')).toBeInTheDocument();
    expect(screen.getByText('Rain jacket')).toBeInTheDocument();
    expect(screen.queryByText('Wool socks')).not.toBeInTheDocument();

    const showPackedSwitch = screen.getByRole('switch', { name: /show packed/i });
    fireEvent.click(showPackedSwitch);

    expect(await screen.findByText('Wool socks')).toBeInTheDocument();
  });

  it('filters across categories via search and shows the hidden-matches line for packed matches', async () => {
    renderPanel();
    await screen.findByText('Clothes');

    const search = screen.getByRole('searchbox', { name: /search the list/i });
    fireEvent.change(search, { target: { value: 'socks' } });

    expect(screen.queryByText('Rain jacket')).not.toBeInTheDocument();
    expect(screen.queryByText('Phone charger')).not.toBeInTheDocument();
    expect(screen.getByText(/1 match is already packed/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /show packed things/i }));
    expect(await screen.findByText('Wool socks')).toBeInTheDocument();
  });

  it('packs an item into the first bag, hides the row, moves focus, and announces in the polite live region', async () => {
    let resolvePatch!: () => void;
    mockPackingApi.patchItem.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePatch = () =>
            resolve({
              id: 'item-1',
              categoryId: 'cat-1',
              name: 'Rain jacket',
              bagId: 'bag-1',
              sortOrder: 0,
            });
        })
    );

    renderPanel();
    await screen.findByText('Clothes');

    fireEvent.click(screen.getByRole('button', { name: /^clothes/i }));
    const packBtn = await screen.findByRole('button', { name: /pack rain jacket into suitcase/i });
    packBtn.focus();
    fireEvent.click(packBtn);

    await waitFor(() => {
      expect(screen.queryByText('Rain jacket')).not.toBeInTheDocument();
    });
    expect(mockPackingApi.patchItem).toHaveBeenCalledWith('trip-1', 'item-1', {
      bagId: 'bag-1',
    });
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: /pack t-shirt into suitcase/i })
    );
    expect(document.querySelector('[aria-live="polite"]')).toHaveTextContent(
      'Rain jacket packed into Suitcase'
    );
    resolvePatch();

    // Packing the last visible row moves focus to the category's Add input
    fireEvent.click(screen.getByRole('button', { name: /pack t-shirt into suitcase/i }));
    await waitFor(() => {
      expect(screen.queryByText('T-shirt')).not.toBeInTheDocument();
    });
    expect(document.activeElement).toBe(screen.getByLabelText('Add to Clothes'));
  });

  it('renames an item in place: Enter saves, Escape restores, blur saves', async () => {
    renderPanel();
    await screen.findByText('Clothes');

    fireEvent.click(screen.getByRole('button', { name: /^clothes/i }));

    // Enter saves
    fireEvent.click(await screen.findByRole('button', { name: 'Rain jacket' }));
    const input = screen.getByLabelText('Thing name');
    expect(input).toHaveValue('Rain jacket');
    fireEvent.change(input, { target: { value: 'Shell jacket' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => {
      expect(mockPackingApi.patchItem).toHaveBeenCalledWith('trip-1', 'item-1', {
        name: 'Shell jacket',
      });
    });
    expect(screen.getByRole('button', { name: 'Shell jacket' })).toBeInTheDocument();

    // Escape restores without calling patchItem again
    mockPackingApi.patchItem.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Shell jacket' }));
    const input2 = screen.getByDisplayValue('Shell jacket');
    fireEvent.change(input2, { target: { value: 'Temporary typo' } });
    fireEvent.keyDown(input2, { key: 'Escape' });

    expect(screen.getByRole('button', { name: 'Shell jacket' })).toBeInTheDocument();
    expect(mockPackingApi.patchItem).not.toHaveBeenCalled();

    // Blur saves
    fireEvent.click(screen.getByRole('button', { name: 'Shell jacket' }));
    const input3 = screen.getByDisplayValue('Shell jacket');
    fireEvent.change(input3, { target: { value: 'Waterproof shell' } });
    fireEvent.blur(input3);

    await waitFor(() => {
      expect(mockPackingApi.patchItem).toHaveBeenCalledWith('trip-1', 'item-1', {
        name: 'Waterproof shell',
      });
    });
  });

  it('deletes an item with an Undo toast that restores it with the same id and index', async () => {
    renderPanel();
    await screen.findByText('Clothes');

    fireEvent.click(screen.getByRole('button', { name: /^clothes/i }));
    const deleteBtn = await screen.findByRole('button', { name: /delete t-shirt/i });
    fireEvent.click(deleteBtn);

    await waitFor(() => {
      expect(screen.queryByText('T-shirt')).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(mockPackingApi.deleteItem).toHaveBeenCalledWith('trip-1', 'item-3');
    });

    const undoBtn = await screen.findByRole('button', { name: /^undo$/i });
    fireEvent.click(undoBtn);

    await waitFor(() => {
      expect(mockPackingApi.putItem).toHaveBeenCalledWith('trip-1', 'item-3', {
        categoryId: 'cat-1',
        name: 'T-shirt',
        insertAtIndex: 2,
        bagId: null,
      });
    });
    expect(await screen.findByText('T-shirt')).toBeInTheDocument();
  });

  it('deletes a category with an Undo toast that calls importList', async () => {
    renderPanel();
    await screen.findByText('Tech');

    const techCard = screen.getByText('Tech').closest('[data-category-card]') as HTMLElement;
    const menuTrigger = within(techCard).getByRole('button', { name: /actions for tech/i });
    fireEvent.keyDown(menuTrigger, { key: 'Enter' });

    const deleteOption = await screen.findByRole('menuitem', { name: /delete category/i });
    fireEvent.click(deleteOption);

    await waitFor(() => {
      expect(screen.queryByText('Tech')).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(mockPackingApi.deleteCategory).toHaveBeenCalledWith('trip-1', 'cat-2');
    });

    const undoBtn = await screen.findByRole('button', { name: /^undo$/i });
    fireEvent.click(undoBtn);

    await waitFor(() => {
      expect(mockPackingApi.importList).toHaveBeenCalledWith('trip-1', {
        categories: [
          {
            id: 'cat-2',
            name: 'Tech',
            insertAtIndex: 1,
            items: [{ id: 'item-4', name: 'Phone charger', bagId: null }],
          },
        ],
      });
    });
    expect(await screen.findByText('Tech')).toBeInTheDocument();
  });

  it('rolls back an optimistic item add and shows a danger toast when putItem fails with a limit error', async () => {
    mockPackingApi.putItem.mockRejectedValueOnce(
      new ApiError(400, 'A list holds at most 400 things.')
    );

    renderPanel();
    await screen.findByText('Clothes');

    fireEvent.click(screen.getByRole('button', { name: /^clothes/i }));
    const addInput = await screen.findByPlaceholderText(/add to clothes/i);
    fireEvent.change(addInput, { target: { value: 'Extra scarf' } });
    fireEvent.submit(addInput.closest('form')!);

    expect(await screen.findByText('A list holds at most 400 things.')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('Extra scarf')).not.toBeInTheDocument();
    });
  });

  it('disables mutations and shows offline notice when offline with a cached list', async () => {
    mockOnline = false;
    mockOffline.getCachedPacking.mockResolvedValueOnce(createInitialList());
    renderPanel();
    await screen.findByText('Clothes');

    expect(mockPackingApi.get).not.toHaveBeenCalled();
    expect(screen.getByText(/read-only until you reconnect/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /add category/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /fill list/i })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /^clothes/i }));
    const addInput = await screen.findByPlaceholderText(/add to clothes/i);
    expect(addInput).toBeDisabled();
    const packBtn = screen.getByRole('button', { name: /pack rain jacket into suitcase/i });
    expect(packBtn).toBeDisabled();
  });

  it('shows the offline empty state when offline without a cached packing list', async () => {
    mockOnline = false;
    mockOffline.getCachedPacking.mockResolvedValueOnce(null);
    renderPanel();

    expect(await screen.findByText(/packing list not available offline/i)).toBeInTheDocument();
    expect(mockPackingApi.get).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /add category/i })).not.toBeInTheDocument();
  });

  it('refreshes offline cache after online fetch and falls back to cached copy on network error', async () => {
    const cached = createInitialList();
    renderPanel();
    await screen.findByText('Clothes');

    await waitFor(() => {
      expect(mockOffline.cachePackingForOffline).toHaveBeenCalledWith('trip-1', cached);
    });

    mockPackingApi.get.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    mockOffline.getCachedPacking.mockResolvedValueOnce(cached);

    renderPanel();
    expect((await screen.findAllByText('Clothes')).length).toBeGreaterThanOrEqual(1);
    expect(mockOffline.getCachedPacking).toHaveBeenCalledWith('trip-1');
  });

  it('choosing a second bag routes pack buttons to it, shows Packing into in dock, and shows bag name on packed items', async () => {
    serverList = {
      ...createInitialList(),
      bags: [
        { id: 'bag-1', name: 'Suitcase', sortOrder: 0 },
        { id: 'bag-2', name: 'Daypack', sortOrder: 1 },
        { id: 'bag-3', name: 'Camera bag', sortOrder: 2 },
      ],
    };

    renderPanel();
    await screen.findByText('Clothes');

    fireEvent.click(screen.getByRole('button', { name: /daypack/i }));
    expect(screen.getByText(/packing into daypack/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^clothes/i }));
    const packBtn = await screen.findByRole('button', { name: /pack rain jacket into daypack/i });
    fireEvent.click(packBtn);

    await waitFor(() => {
      expect(mockPackingApi.patchItem).toHaveBeenCalledWith('trip-1', 'item-1', {
        bagId: 'bag-2',
      });
    });

    // Show packed reveals packed items with their bag names underneath
    fireEvent.click(screen.getByRole('switch', { name: /show packed/i }));
    const clothesCard = screen.getByText('Clothes').closest('[data-category-card]') as HTMLElement;
    expect(await within(clothesCard).findByText('Daypack')).toBeInTheDocument();
    expect(within(clothesCard).getByText('Suitcase')).toBeInTheDocument();
  });

  it('removes a bag via menu, unpacks its items, and Undo re-creates the bag and re-packs its items', async () => {
    serverList = {
      ...createInitialList(),
      bags: [
        { id: 'bag-1', name: 'Suitcase', sortOrder: 0 },
        { id: 'bag-2', name: 'Daypack', sortOrder: 1 },
      ],
    };

    renderPanel();
    await screen.findByText('Clothes');

    const bagMenuBtn = screen.getByRole('button', { name: /actions for suitcase/i });
    fireEvent.keyDown(bagMenuBtn, { key: 'Enter' });
    const removeItem = await screen.findByRole('menuitem', { name: /remove suitcase/i });
    fireEvent.click(removeItem);

    await waitFor(() => {
      expect(mockPackingApi.deleteBag).toHaveBeenCalledWith('trip-1', 'bag-1');
    });
    // Wool socks was packed in Suitcase and is now unpacked again (singular wording for 1 thing)
    expect(await screen.findByText('Wool socks')).toBeInTheDocument();
    expect(screen.getAllByText(/its 1 thing is unpacked again/i).length).toBeGreaterThan(0);
    expect(screen.getByText('0 of 4 packed')).toBeInTheDocument();

    const undoBtn = screen.getByRole('button', { name: /^undo$/i });
    fireEvent.click(undoBtn);

    await waitFor(() => {
      expect(mockPackingApi.putBag).toHaveBeenCalledWith('trip-1', 'bag-1', 'Suitcase');
      expect(mockPackingApi.patchItem).toHaveBeenCalledWith('trip-1', 'item-2', {
        bagId: 'bag-1',
      });
    });
    expect(await screen.findByText('1 of 4 packed')).toBeInTheDocument();
  });

  it('serializes category creation and immediate item creation so putItem waits for putCategory', async () => {
    const callOrder: string[] = [];
    let resolveCategory!: () => void;

    mockPackingApi.putCategory.mockImplementationOnce(
      async (_tripId: string, id: string, name: string) => {
        callOrder.push('putCategory:start');
        await new Promise<void>((resolve) => {
          resolveCategory = resolve;
        });
        serverList = applyOp(serverList, { type: 'putCategory', id, name });
        callOrder.push('putCategory:end');
        return structuredClone(serverList.categories.find((c) => c.id === id)!);
      }
    );

    mockPackingApi.putItem.mockImplementationOnce(async (_tripId: string, id: string, body) => {
      callOrder.push('putItem:start');
      if (!serverList.categories.some((c) => c.id === body.categoryId)) {
        throw new ApiError(404, 'Category not found');
      }
      serverList = applyOp(serverList, {
        type: 'putItem',
        id,
        categoryId: body.categoryId,
        name: body.name,
      });
      callOrder.push('putItem:end');
      const cat = serverList.categories.find((c) => c.id === body.categoryId)!;
      return structuredClone(cat.items.find((i) => i.id === id)!);
    });

    renderPanel();
    await screen.findByText('Clothes');

    fireEvent.click(screen.getByRole('button', { name: /add category/i }));
    const catInput = screen.getByLabelText(/category name/i);
    fireEvent.change(catInput, { target: { value: 'Food' } });
    fireEvent.keyDown(catInput, { key: 'Enter' });

    const addToFood = await screen.findByLabelText('Add to Food');
    fireEvent.change(addToFood, { target: { value: 'Trail mix' } });
    fireEvent.submit(addToFood.closest('form')!);

    // putCategory is still pending, so putItem must NOT have been sent yet
    await waitFor(() => {
      expect(callOrder).toEqual(['putCategory:start']);
    });
    expect(mockPackingApi.putItem).not.toHaveBeenCalled();

    // Once putCategory resolves, putItem runs and succeeds without 404
    resolveCategory();

    await waitFor(() => {
      expect(callOrder).toEqual([
        'putCategory:start',
        'putCategory:end',
        'putItem:start',
        'putItem:end',
      ]);
    });
    expect(screen.getByText('Trail mix')).toBeInTheDocument();
  });

  it('does not wipe a succeeding queued mutation when an earlier mutation fails and reconciles via refetch', async () => {
    let rejectFirst!: (err: unknown) => void;
    mockPackingApi.patchItem
      .mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            rejectFirst = reject;
          })
      )
      .mockImplementationOnce(async (_tripId: string, id: string, body) => {
        serverList = applyOp(serverList, { type: 'patchItem', id, ...body });
        const cat = serverList.categories.find((c) => c.items.some((i) => i.id === id))!;
        return structuredClone(cat.items.find((i) => i.id === id)!);
      });

    renderPanel();
    await screen.findByText('Clothes');

    fireEvent.click(screen.getByRole('button', { name: /^clothes/i }));
    const packJacket = await screen.findByRole('button', {
      name: /pack rain jacket into suitcase/i,
    });
    const packTshirt = screen.getByRole('button', {
      name: /pack t-shirt into suitcase/i,
    });

    // Trigger both pack mutations back-to-back
    fireEvent.click(packJacket);
    fireEvent.click(packTshirt);

    await waitFor(() => {
      expect(mockPackingApi.patchItem).toHaveBeenCalledTimes(1);
    });

    // Fail the first mutation while the second is queued
    rejectFirst(new ApiError(500, 'Server hiccup'));

    // Second mutation still runs and server reconciliation leaves T-shirt packed and Rain jacket unpacked
    await waitFor(() => {
      expect(mockPackingApi.patchItem).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText('Rain jacket')).toBeInTheDocument();
    expect(screen.queryByText('T-shirt')).not.toBeInTheDocument();
    expect(screen.getByText('2 of 4 packed')).toBeInTheDocument();
  });

  it('nulls out a deleted bagId when undoing deletion of an item that belonged to that bag', async () => {
    serverList = {
      ...createInitialList(),
      bags: [
        { id: 'bag-1', name: 'Suitcase', sortOrder: 0 },
        { id: 'bag-2', name: 'Daypack', sortOrder: 1 },
      ],
    };

    renderPanel();
    await screen.findByText('Clothes');

    // Reveal Wool socks (packed in Suitcase) and delete it
    fireEvent.click(screen.getByRole('switch', { name: /show packed/i }));
    fireEvent.click(screen.getByRole('button', { name: /^clothes/i }));
    fireEvent.click(await screen.findByRole('button', { name: /delete wool socks/i }));

    await waitFor(() => {
      expect(mockPackingApi.deleteItem).toHaveBeenCalledWith('trip-1', 'item-2');
    });

    // Delete Suitcase before clicking Undo on Wool socks
    const bagMenuBtn = screen.getByRole('button', { name: /actions for suitcase/i });
    fireEvent.keyDown(bagMenuBtn, { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitem', { name: /remove suitcase/i }));

    await waitFor(() => {
      expect(mockPackingApi.deleteBag).toHaveBeenCalledWith('trip-1', 'bag-1');
    });

    // Click the first toast's Undo (Removed Wool socks); Radix Toast also mounts an async sr-only announcer span
    const deletedToast = screen
      .getAllByText(/removed wool socks/i)
      .map((el) => el.closest('li'))
      .find((li): li is HTMLLIElement => li !== null);
    expect(deletedToast).toBeTruthy();
    fireEvent.click(within(deletedToast!).getByRole('button', { name: /^undo$/i }));

    await waitFor(() => {
      expect(mockPackingApi.putItem).toHaveBeenCalledWith('trip-1', 'item-2', {
        categoryId: 'cat-1',
        name: 'Wool socks',
        insertAtIndex: 1,
        bagId: null,
      });
    });
  });

  it('packs an entire category via Pack all into <bag> in the card menu', async () => {
    renderPanel();
    await screen.findByText('Clothes');

    const clothesCard = screen.getByText('Clothes').closest('[data-category-card]') as HTMLElement;
    const menuTrigger = within(clothesCard).getByRole('button', { name: /actions for clothes/i });
    fireEvent.keyDown(menuTrigger, { key: 'Enter' });

    const packAll = await screen.findByRole('menuitem', { name: /pack all into suitcase/i });
    fireEvent.click(packAll);

    await waitFor(() => {
      expect(mockPackingApi.packCategory).toHaveBeenCalledWith('trip-1', 'cat-1', 'bag-1');
    });
    expect(await within(clothesCard).findByText('3 of 3')).toBeInTheDocument();
  });

  it('shows standard error state with retry and no add inputs when load fails with 403', async () => {
    mockPackingApi.get.mockRejectedValueOnce(new ApiError(403, 'Forbidden'));

    renderPanel();

    expect(await screen.findByText(/could not load packing list/i)).toBeInTheDocument();
    expect(screen.getByText('Forbidden')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /all trips/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /add category/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  });
});

describe('TripLayout packing tab visibility', () => {
  const baseProps = {
    view: 'itinerary' as const,
    onViewChange: vi.fn(),
    layoutMode: 'list' as const,
    onLayoutModeChange: vi.fn(),
    days: [],
    activeDayId: null,
    onSelectDay: vi.fn(),
    headerLeading: <span>Trip</span>,
    headerTrailing: <span>Actions</span>,
    renderTimeline: () => <div>Timeline</div>,
    renderMap: () => <div>Map</div>,
    renderTickets: () => <div>Tickets</div>,
    renderNotes: () => <div>Notes</div>,
  };

  it('renders the Packing tab only when renderPacking is passed', () => {
    const { rerender } = render(
      <ThemeProvider>
        <MemoryRouter>
          <TripLayout {...baseProps} />
        </MemoryRouter>
      </ThemeProvider>
    );

    expect(screen.queryByRole('radio', { name: /packing/i })).not.toBeInTheDocument();

    rerender(
      <ThemeProvider>
        <MemoryRouter>
          <TripLayout {...baseProps} renderPacking={() => <div>Packing view</div>} />
        </MemoryRouter>
      </ThemeProvider>
    );

    expect(screen.getByRole('radio', { name: /packing/i })).toBeInTheDocument();
  });

  it('marks the active tab with aria-current in a 5-tab BottomNav', () => {
    render(
      <ThemeProvider>
        <BottomNav
          activeId="packing"
          onSelect={vi.fn()}
          items={[
            { id: 'itinerary', label: 'Plan', icon: <span /> },
            { id: 'map', label: 'Karte', icon: <span /> },
            { id: 'tickets', label: 'Tickets', icon: <span /> },
            { id: 'notes', label: 'Notizen', icon: <span /> },
            { id: 'packing', label: 'Packliste', icon: <span /> },
          ]}
        />
      </ThemeProvider>
    );

    expect(screen.getByRole('button', { name: 'Packliste' })).toHaveAttribute(
      'aria-current',
      'page'
    );
  });
});

describe('PackingPanel group card integration', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
    mockOnline = true;
    vi.clearAllMocks();
    mockOffline.cachePackingForOffline.mockResolvedValue(undefined);
    mockOffline.getCachedPacking.mockResolvedValue(null);
    mockOffline.cacheGroupPackingForOffline.mockResolvedValue(undefined);
    mockOffline.getCachedGroupPacking.mockResolvedValue(null);
    setupDefaultApiMocks();
  });

  it('hides shared category cards on solo trips (memberCount=1) and does not fetch group data', async () => {
    renderPanel(1);
    await screen.findByText('Clothes');

    expect(
      screen.queryByRole('region', { name: 'Camping gear' })
    ).not.toBeInTheDocument();
    expect(mockPackingApi.group.get).not.toHaveBeenCalled();
    expect(screen.getByText('1 of 4 packed')).toBeInTheDocument();
  });

  it('renders shared category cards first on multi-member trips and combines brought-by-me items across multiple shared categories into dock totals and bag chip counts', async () => {
    serverGroup = {
      ...createInitialGroupCard(),
      categories: [
        ...createInitialGroupCard().categories,
        {
          id: 'gcat-2',
          name: 'Kitchen',
          sortOrder: 1,
          unclaimedCount: 0,
          canDelete: true,
          items: [
            {
              id: 'g-5',
              categoryId: 'gcat-2',
              name: 'Coffee pot',
              broughtByUserId: 'user-1',
              broughtByDisplayName: 'Alex',
              isBroughtByMe: true,
              isPacked: true,
              bagId: 'bag-1',
              sortOrder: 0,
              canDelete: true,
            },
          ],
        },
      ],
    };

    renderPanel(2);

    const groupRegion = await screen.findByRole('region', {
      name: 'Camping gear',
    });
    const kitchenRegion = screen.getByRole('region', { name: 'Kitchen' });
    const clothesRegion = screen.getByRole('region', { name: 'Clothes' });
    // Shared category cards appear before personal categories in DOM order
    expect(
      groupRegion.compareDocumentPosition(clothesRegion) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      kitchenRegion.compareDocumentPosition(clothesRegion) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    // Personal: 1 packed of 4 (bag-1 has 1).
    // Shared: Tent (mine, packed in bag-1) + First-aid kit (mine, unpacked) + Coffee pot (mine, packed in bag-1).
    // Combined totals: 3 of 7 packed; Suitcase chip count: 3.
    expect(screen.getByText('3 of 7 packed')).toBeInTheDocument();
    const suitcaseChip = screen.getByRole('button', {
      name: /suitcase/i,
      pressed: true,
    });
    expect(suitcaseChip).toHaveTextContent('3');
  });

  it('creates a named shared category directly via DraftCategoryCard Shared toggle', async () => {
    renderPanel(2);
    await screen.findByRole('region', { name: 'Camping gear' });

    fireEvent.click(screen.getByRole('button', { name: /add category/i }));
    const nameInput = screen.getByLabelText('Category name');
    const sharedToggle = screen.getByRole('button', { name: 'Shared' });
    expect(sharedToggle).toHaveAttribute('aria-pressed', 'false');

    fireEvent.change(nameInput, { target: { value: 'Camp kitchen' } });
    // Clicking the toggle must not blur/cancel the input
    fireEvent.mouseDown(sharedToggle);
    fireEvent.click(sharedToggle);
    expect(sharedToggle).toHaveAttribute('aria-pressed', 'true');

    fireEvent.keyDown(nameInput, { key: 'Enter' });

    await waitFor(() => {
      expect(mockPackingApi.group.putCategory).toHaveBeenCalledWith(
        'trip-1',
        expect.any(String),
        'Camp kitchen'
      );
    });
    expect(
      await screen.findByRole('region', { name: 'Camp kitchen' })
    ).toBeInTheDocument();
  });

  it('toggles a personal category to Shared and back to Personal, and shows 409 conflict toast when another member brings items', async () => {
    renderPanel(2);
    await screen.findByRole('region', { name: 'Camping gear' });

    // Share personal category "Tech"
    const techMenu = screen.getByRole('button', { name: 'Actions for Tech' });
    fireEvent.keyDown(techMenu, { key: 'Enter' });
    const shareItem = await screen.findByRole('menuitem', {
      name: 'Share with group',
    });
    fireEvent.click(shareItem);

    await waitFor(() => {
      expect(mockPackingApi.shareCategory).toHaveBeenCalledWith('trip-1', 'cat-2');
    });
    expect(
      (await screen.findAllByText('Shared Tech with the group')).length
    ).toBeGreaterThan(0);
    expect(
      document.querySelector('[data-group-packing-card="cat-2"]')
    ).toBeInTheDocument();

    // Unshare "Tech" back to Personal
    const sharedTechMenu = screen.getByRole('button', {
      name: 'Actions for Tech',
    });
    fireEvent.keyDown(sharedTechMenu, { key: 'Enter' });
    const makePersonalItem = await screen.findByRole('menuitem', {
      name: 'Make personal',
    });
    fireEvent.click(makePersonalItem);

    await waitFor(() => {
      expect(mockPackingApi.group.unshareCategory).toHaveBeenCalledWith(
        'trip-1',
        'cat-2'
      );
    });
    expect(await screen.findByText('Made Tech personal')).toBeInTheDocument();
    expect(
      document.querySelector('[data-category-card="cat-2"]')
    ).toBeInTheDocument();

    // 409 Conflict when unsharing "Camping gear"
    mockPackingApi.group.unshareCategory.mockRejectedValueOnce(
      new ApiError(409, 'Another member is bringing items in this category')
    );
    const campMenu = screen.getByRole('button', {
      name: 'Actions for Camping gear',
    });
    fireEvent.keyDown(campMenu, { key: 'Enter' });
    fireEvent.click(
      await screen.findByRole('menuitem', { name: 'Make personal' })
    );
    expect(
      await screen.findByText(
        'Another member is bringing items in this category'
      )
    ).toBeInTheDocument();
  });

  it('unpacks brought-by-me group items packed in a deleted bag, counts them in the toast, and Undo re-packs them', async () => {
    serverList = {
      ...createInitialList(),
      bags: [
        { id: 'bag-1', name: 'Suitcase', sortOrder: 0 },
        { id: 'bag-2', name: 'Daypack', sortOrder: 1 },
      ],
    };
    serverGroup = {
      categories: [
        {
          id: 'gcat-1',
          name: 'Camping gear',
          sortOrder: 0,
          unclaimedCount: 0,
          canDelete: true,
          items: [
            {
              id: 'g-2',
              categoryId: 'gcat-1',
              name: 'Tent',
              broughtByUserId: 'user-1',
              broughtByDisplayName: 'Alex',
              isBroughtByMe: true,
              isPacked: true,
              bagId: 'bag-2',
              sortOrder: 0,
              canDelete: true,
            },
          ],
        },
      ],
      unclaimedCount: 0,
      memberCount: 2,
    };

    renderPanel(2);
    await screen.findByRole('region', { name: 'Camping gear' });

    // 1 personal in bag-1 + 1 group in bag-2 = 2 of 5 packed; Daypack count = 1
    expect(screen.getByText('2 of 5 packed')).toBeInTheDocument();
    const daypackChip = screen.getByRole('button', { name: /daypack/i });
    expect(daypackChip).toHaveTextContent('1');

    // Select Daypack and remove it
    fireEvent.click(daypackChip);
    const bagMenuBtn = screen.getByRole('button', {
      name: /actions for daypack/i,
    });
    fireEvent.keyDown(bagMenuBtn, { key: 'Enter' });
    fireEvent.click(
      await screen.findByRole('menuitem', { name: /remove daypack/i })
    );

    // Toast counts the brought-by-me group item and Tent unpacks immediately
    expect(
      (
        await screen.findAllByText(
          /removed daypack\. its 1 thing is unpacked again\./i
        )
      ).length
    ).toBeGreaterThan(0);
    await waitFor(() => {
      expect(screen.getByText('1 of 5 packed')).toBeInTheDocument();
    });

    // Undo re-creates Daypack and re-packs Tent via group PATCH
    fireEvent.click(screen.getByRole('button', { name: /^undo$/i }));
    await waitFor(() => {
      expect(mockPackingApi.putBag).toHaveBeenCalledWith('trip-1', 'bag-2', 'Daypack');
      expect(mockPackingApi.group.patchItem).toHaveBeenCalledWith('trip-1', 'g-2', {
        bagId: 'bag-2',
      });
    });
    await waitFor(() => {
      expect(screen.getByText('2 of 5 packed')).toBeInTheDocument();
    });
  });

  it('rolls back and invalidates Group Card if DELETE bag fails', async () => {
    serverList = {
      ...createInitialList(),
      bags: [
        { id: 'bag-1', name: 'Suitcase', sortOrder: 0 },
        { id: 'bag-2', name: 'Daypack', sortOrder: 1 },
      ],
    };
    serverGroup = {
      categories: [
        {
          id: 'gcat-1',
          name: 'Camping gear',
          sortOrder: 0,
          unclaimedCount: 0,
          canDelete: true,
          items: [
            {
              id: 'g-2',
              categoryId: 'gcat-1',
              name: 'Tent',
              broughtByUserId: 'user-1',
              broughtByDisplayName: 'Alex',
              isBroughtByMe: true,
              isPacked: true,
              bagId: 'bag-2',
              sortOrder: 0,
              canDelete: true,
            },
          ],
        },
      ],
      unclaimedCount: 0,
      memberCount: 2,
    };
    mockPackingApi.deleteBag.mockRejectedValueOnce(new ApiError(500, 'Server boom'));

    renderPanel(2);
    await screen.findByRole('region', { name: 'Camping gear' });
    expect(screen.getByText('2 of 5 packed')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /daypack/i }));
    fireEvent.keyDown(
      screen.getByRole('button', { name: /actions for daypack/i }),
      { key: 'Enter' }
    );
    fireEvent.click(
      await screen.findByRole('menuitem', { name: /remove daypack/i })
    );

    expect(await screen.findByText('Server boom')).toBeInTheDocument();
    await waitFor(() => {
      expect(mockPackingApi.group.get).toHaveBeenCalledTimes(2);
      expect(screen.getByText('2 of 5 packed')).toBeInTheDocument();
    });
  });

  it('hides stale cached shared cards immediately when memberCount drops from 2 to 1', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const { rerender } = render(
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <ToastProvider>
            <MemoryRouter>
              <PackingPanel
                tripId="trip-1"
                tripTitle="Japan in spring"
                memberCount={2}
              />
            </MemoryRouter>
          </ToastProvider>
        </ThemeProvider>
      </QueryClientProvider>
    );

    await screen.findByRole('region', { name: 'Camping gear' });
    expect(screen.getByText('2 of 6 packed')).toBeInTheDocument();

    rerender(
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <ToastProvider>
            <MemoryRouter>
              <PackingPanel
                tripId="trip-1"
                tripTitle="Japan in spring"
                memberCount={1}
              />
            </MemoryRouter>
          </ToastProvider>
        </ThemeProvider>
      </QueryClientProvider>
    );

    expect(
      screen.queryByRole('region', { name: 'Camping gear' })
    ).not.toBeInTheDocument();
    expect(screen.getByText('1 of 4 packed')).toBeInTheDocument();
  });

  it('shows quiet inline retry card when Group Card fails to load, even with no personal categories', async () => {
    serverList = {
      id: 'list-1',
      bags: [{ id: 'bag-1', name: 'Suitcase', sortOrder: 0 }],
      categories: [],
      packedCount: 0,
      totalCount: 0,
    };
    mockPackingApi.group.get
      .mockRejectedValueOnce(new ApiError(500, 'Group load error'))
      .mockResolvedValueOnce(structuredClone(serverGroup));

    renderPanel(2);

    const errorRegion = await screen.findByRole('region', { name: 'For the group' });
    expect(
      within(errorRegion).getByText('Could not load group things.')
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /add category/i })
    ).toBeInTheDocument();

    fireEvent.click(within(errorRegion).getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(screen.getByText('Camping stove')).toBeInTheDocument();
    });
  });

  it('disables shared card mutations on desktop when offline (readOnly)', async () => {
    mockOnline = false;
    mockOffline.getCachedPacking.mockResolvedValue(createInitialList());
    mockOffline.getCachedGroupPacking.mockResolvedValue(createInitialGroupCard());

    renderPanel(2);
    const groupRegion = await screen.findByRole('region', {
      name: 'Camping gear',
    });

    fireEvent.click(within(groupRegion).getByRole('button', { name: /^camping gear/i }));

    expect(within(groupRegion).getByRole('button', { name: "I'll bring it" })).toBeDisabled();
    expect(within(groupRegion).getByRole('button', { name: 'Camping stove' })).toBeDisabled();
    expect(within(groupRegion).getByLabelText('Add to Camping gear')).toBeDisabled();
    expect(
      within(groupRegion).queryByRole('button', { name: 'Delete Camping stove' })
    ).not.toBeInTheDocument();
  });

  it('shows empty state when both personal and shared categories are empty, and shows grid when shared categories exist', async () => {
    serverList = {
      id: 'list-1',
      bags: [{ id: 'bag-1', name: 'Suitcase', sortOrder: 0 }],
      categories: [],
      packedCount: 0,
      totalCount: 0,
    };
    serverGroup = {
      categories: [],
      unclaimedCount: 0,
      memberCount: 2,
    };

    const { unmount } = renderPanel(2);
    expect(
      await screen.findByText('Nothing on your packing list yet')
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /add category/i })
    ).toBeInTheDocument();
    unmount();

    serverGroup = createInitialGroupCard();
    renderPanel(2);
    expect(
      await screen.findByRole('region', { name: 'Camping gear' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /add category/i })
    ).toBeInTheDocument();
  });

  it('keeps only one card open at a time across shared and personal categories, and searches group items cleanly', async () => {
    renderPanel(2);

    const groupHeader = await screen.findByRole('button', {
      name: /^camping gear/i,
    });
    const clothesHeader = screen.getByRole('button', { name: /^clothes/i });

    expect(groupHeader).toHaveAttribute('aria-expanded', 'false');
    expect(clothesHeader).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(groupHeader);
    expect(groupHeader).toHaveAttribute('aria-expanded', 'true');
    expect(clothesHeader).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(clothesHeader);
    expect(groupHeader).toHaveAttribute('aria-expanded', 'false');
    expect(clothesHeader).toHaveAttribute('aria-expanded', 'true');

    // Searching for an item that exists only in the shared card still renders that shared card
    const search = screen.getByRole('searchbox', { name: /search the list/i });
    fireEvent.change(search, { target: { value: 'lantern' } });

    expect(
      screen.getByRole('region', { name: 'Camping gear' })
    ).toBeInTheDocument();
    expect(screen.getByText('Lantern')).toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Clothes' })
    ).not.toBeInTheDocument();
  });

  it('DraftCategoryCard cancels on Escape while focus is on Shared toggle, prevents blur on touch pointerDown, and auto-closes when readOnly becomes true', async () => {
    const view = renderPanel(2);
    await screen.findByRole('region', { name: 'Camping gear' });

    fireEvent.click(screen.getByRole('button', { name: /add category/i }));
    const nameInput = screen.getByLabelText('Category name');
    const sharedToggle = screen.getByRole('button', { name: 'Shared' });

    fireEvent.change(nameInput, { target: { value: 'Camp kitchen' } });

    // Non-keyboard pointerDown prevents blur before click on touch tablets
    const touchDown = new Event('pointerdown', { bubbles: true, cancelable: true });
    Object.defineProperty(touchDown, 'pointerType', { value: 'touch' });
    sharedToggle.dispatchEvent(touchDown);
    expect(touchDown.defaultPrevented).toBe(true);

    // Keyboard pointerDown does not prevent default
    const keyboardDown = new Event('pointerdown', {
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(keyboardDown, 'pointerType', { value: 'keyboard' });
    sharedToggle.dispatchEvent(keyboardDown);
    expect(keyboardDown.defaultPrevented).toBe(false);

    // Focus the Shared toggle and press Escape -> cancels cleanly without creating a category
    sharedToggle.focus();
    fireEvent.keyDown(sharedToggle, { key: 'Escape' });

    expect(screen.queryByLabelText('Category name')).not.toBeInTheDocument();
    expect(mockPackingApi.putCategory).not.toHaveBeenCalled();
    expect(mockPackingApi.group.putCategory).not.toHaveBeenCalled();

    // Auto-close DraftCategoryCard if readOnly becomes true while open
    fireEvent.click(screen.getByRole('button', { name: /add category/i }));
    expect(screen.getByLabelText('Category name')).toBeInTheDocument();

    mockOnline = false;
    view.rerender(
      <QueryClientProvider client={view.queryClient}>
        <MemoryRouter>
          <ThemeProvider>
            <ToastProvider>
              <PackingPanel
                tripId="trip-1"
                tripTitle="Alps loop"
                memberCount={2}
              />
            </ToastProvider>
          </ThemeProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.queryByLabelText('Category name')).not.toBeInTheDocument();
    });
  });

  it('re-targets openCategoryId when a newly created shared category remaps to an existing server ID', async () => {
    mockPackingApi.group.putCategory.mockResolvedValueOnce({
      id: 'gcat-1',
      name: 'Camping gear',
      sortOrder: 0,
      unclaimedCount: 1,
      canDelete: true,
      items: [],
    });

    renderPanel(2);
    await screen.findByRole('region', { name: 'Camping gear' });

    fireEvent.click(screen.getByRole('button', { name: /add category/i }));
    const nameInput = screen.getByLabelText('Category name');
    const sharedToggle = screen.getByRole('button', { name: 'Shared' });

    fireEvent.change(nameInput, { target: { value: 'Camping gear' } });
    fireEvent.click(sharedToggle);
    fireEvent.keyDown(nameInput, { key: 'Enter' });

    await waitFor(() => {
      const groupHeader = screen.getByRole('button', { name: /^camping gear/i });
      expect(groupHeader).toHaveAttribute('aria-expanded', 'true');
    });
  });

  it('does not clobber a newly opened card if the user switches cards while sharePersonalCategory is in-flight', async () => {
    let resolveShare!: (res: {
      list: PackingListDto;
      group: GroupPackingCardDto;
    }) => void;
    mockPackingApi.shareCategory.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveShare = resolve;
      })
    );

    renderPanel(2);
    const clothesHeader = await screen.findByRole('button', {
      name: /^clothes/i,
    });
    const techHeader = screen.getByRole('button', { name: /^tech/i });

    // Open Clothes first
    fireEvent.click(clothesHeader);
    expect(clothesHeader).toHaveAttribute('aria-expanded', 'true');

    // Trigger Share with group from Clothes menu
    const clothesRegion = screen.getByRole('region', { name: 'Clothes' });
    const actionsBtn = within(clothesRegion).getByRole('button', {
      name: /actions for clothes/i,
    });
    fireEvent.keyDown(actionsBtn, { key: 'Enter' });
    const shareItem = await screen.findByRole('menuitem', {
      name: /share with group/i,
    });
    fireEvent.click(shareItem);

    await waitFor(() =>
      expect(mockPackingApi.shareCategory).toHaveBeenCalledWith('trip-1', 'cat-1')
    );

    // Re-opening menu while share is in-flight shows Share with group disabled
    fireEvent.keyDown(actionsBtn, { key: 'Enter' });
    const disabledShareItem = await screen.findByRole('menuitem', {
      name: /share with group/i,
    });
    expect(disabledShareItem).toHaveAttribute('aria-disabled', 'true');
    fireEvent.keyDown(disabledShareItem, { key: 'Escape' });

    // While share POST is still in-flight, user opens Tech card
    fireEvent.click(techHeader);
    expect(techHeader).toHaveAttribute('aria-expanded', 'true');

    // Resolve share POST moving Clothes to group
    const nextList: PackingListDto = {
      ...serverList,
      categories: serverList.categories.filter((c) => c.id !== 'cat-1'),
      packedCount: 0,
      totalCount: 1,
    };
    const nextGroup: GroupPackingCardDto = {
      ...serverGroup,
      categories: [
        ...serverGroup.categories,
        {
          id: 'cat-1',
          name: 'Clothes',
          sortOrder: 1,
          unclaimedCount: 3,
          canDelete: true,
          items: [],
        },
      ],
      unclaimedCount: 4,
    };

    resolveShare({ list: nextList, group: nextGroup });

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /^clothes/i })
      ).toHaveAttribute('aria-expanded', 'false');
    });
    expect(
      screen.getByRole('button', { name: /^tech/i })
    ).toHaveAttribute('aria-expanded', 'true');
  });
});
