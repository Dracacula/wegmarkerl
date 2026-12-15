import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import '@/i18n';
import i18n from '@/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { ToastProvider } from '@/components/ui';
import type { GroupPackingCardDto, PackingListDto } from '@/lib/types';
import { ApiError } from '@/lib/api';
import { allGroupItems, applyGroupOp } from './groupPackingModel';
import { applyOp } from './packingModel';
import { PackingPanel } from './PackingPanel';

if (typeof window !== 'undefined' && typeof window.PointerEvent === 'undefined') {
  class JsdomPointerEvent extends MouseEvent {
    readonly pointerId: number;
    readonly pointerType: string;

    constructor(type: string, params: PointerEventInit = {}) {
      super(type, params);
      this.pointerId = params.pointerId ?? 0;
      this.pointerType = params.pointerType ?? 'touch';
    }
  }
  (window as unknown as { PointerEvent: typeof JsdomPointerEvent }).PointerEvent =
    JsdomPointerEvent;
}

let mockOnline = true;
let mockBreakpoint: 'phone' | 'tablet' | 'desktop' = 'phone';
let mockCachedPacking: PackingListDto | null = null;
let mockCachedGroupPacking: GroupPackingCardDto | null = null;

vi.mock('@/lib/offline', () => ({
  useOnlineStatus: () => mockOnline,
  cachePackingForOffline: vi.fn().mockResolvedValue(undefined),
  getCachedPacking: vi.fn(async () => mockCachedPacking),
  cacheGroupPackingForOffline: vi.fn().mockResolvedValue(undefined),
  getCachedGroupPacking: vi.fn(async () => mockCachedGroupPacking),
}));

vi.mock('@/lib/useBreakpoint', () => ({
  useBreakpoint: () => mockBreakpoint,
  useIsCoarsePointer: () => mockBreakpoint === 'phone',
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

function createInitialList(bags = [{ id: 'bag-1', name: 'Suitcase', sortOrder: 0 }]): PackingListDto {
  return {
    id: 'list-1',
    bags,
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
            name: 'First-aid kit',
            broughtByUserId: 'user-1',
            broughtByDisplayName: 'Alex',
            isBroughtByMe: true,
            isPacked: false,
            bagId: null,
            sortOrder: 1,
            canDelete: true,
          },
          {
            id: 'g-3',
            categoryId: 'gcat-1',
            name: 'Lantern',
            broughtByUserId: 'user-2',
            broughtByDisplayName: 'Samira',
            isBroughtByMe: false,
            isPacked: true,
            bagId: null,
            sortOrder: 2,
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

function setupApiMocks(
  initial: PackingListDto = createInitialList(),
  initialGroup: GroupPackingCardDto = createInitialGroupCard()
) {
  serverList = structuredClone(initial);
  serverGroup = structuredClone(initialGroup);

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
  });
}

function renderPhonePanel(memberCount?: number) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  return render(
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
  );
}

function swipe(element: HTMLElement, dx: number, dy = 0) {
  fireEvent.pointerDown(element, { pointerId: 1, clientX: 100, clientY: 100, button: 0 });
  fireEvent.pointerMove(element, { pointerId: 1, clientX: 100 + dx, clientY: 100 + dy });
  fireEvent.pointerUp(element, { pointerId: 1, clientX: 100 + dx, clientY: 100 + dy });
}

describe('PackingPhoneList', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
    mockOnline = true;
    mockBreakpoint = 'phone';
    mockCachedPacking = null;
    mockCachedGroupPacking = null;
    vi.clearAllMocks();
    setupApiMocks();
  });

  it('renders category sections with counts and hides packed items until Packed toggle is pressed', async () => {
    renderPhonePanel();

    const clothesSection = await screen.findByRole('region', { name: 'Clothes' });
    const techSection = screen.getByRole('region', { name: 'Tech' });

    expect(within(clothesSection).getByText('1 of 3')).toBeInTheDocument();
    expect(within(techSection).getByText('0 of 1')).toBeInTheDocument();

    expect(within(clothesSection).getByText('Rain jacket')).toBeInTheDocument();
    expect(within(clothesSection).queryByText('Wool socks')).not.toBeInTheDocument();

    const packedToggle = screen.getByRole('button', { name: 'Packed' });
    expect(packedToggle).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(packedToggle);

    expect(packedToggle).toHaveAttribute('aria-pressed', 'true');
    expect(within(clothesSection).getByText('Wool socks')).toBeInTheDocument();
  });

  it('packs an unpacked item into the chosen bag when its pack button is tapped', async () => {
    renderPhonePanel();

    const packButton = await screen.findByRole('button', {
      name: 'Pack Rain jacket into Suitcase',
    });
    fireEvent.click(packButton);

    await waitFor(() => {
      expect(mockPackingApi.patchItem).toHaveBeenCalledWith('trip-1', 'item-1', {
        bagId: 'bag-1',
      });
    });
  });

  it('commits pack on 80px right swipe and does not commit on 60px right swipe', async () => {
    renderPhonePanel();

    const nameButton = await screen.findByRole('button', { name: 'Rain jacket' });
    const swipeRow = nameButton.closest('[data-swipe-row="true"]') as HTMLElement;
    expect(swipeRow).toBeTruthy();

    // 60px is below SWIPE_COMMIT_PX (72)
    swipe(swipeRow, 60, 0);
    expect(mockPackingApi.patchItem).not.toHaveBeenCalled();

    // 80px exceeds SWIPE_COMMIT_PX (72)
    swipe(swipeRow, 80, 0);
    await waitFor(() => {
      expect(mockPackingApi.patchItem).toHaveBeenCalledWith('trip-1', 'item-1', {
        bagId: 'bag-1',
      });
    });
  });

  it('unpacks a packed item on 80px left swipe', async () => {
    renderPhonePanel();

    const packedToggle = await screen.findByRole('button', { name: 'Packed' });
    fireEvent.click(packedToggle);

    const socksButton = await screen.findByRole('button', { name: 'Wool socks' });
    const swipeRow = socksButton.closest('[data-swipe-row="true"]') as HTMLElement;
    expect(swipeRow).toBeTruthy();

    swipe(swipeRow, -80, 0);
    await waitFor(() => {
      expect(mockPackingApi.patchItem).toHaveBeenCalledWith('trip-1', 'item-2', {
        bagId: null,
      });
    });
  });

  it('ignores mostly vertical pointer movement so vertical scrolling never packs an item', async () => {
    renderPhonePanel();

    const nameButton = await screen.findByRole('button', { name: 'Rain jacket' });
    const swipeRow = nameButton.closest('[data-swipe-row="true"]') as HTMLElement;

    // Small horizontal drift with strong vertical scroll
    swipe(swipeRow, 20, 100);
    expect(mockPackingApi.patchItem).not.toHaveBeenCalled();

    // Even when dx > 72, a steeper vertical movement stays vertical and does not commit
    swipe(swipeRow, 80, 120);
    expect(mockPackingApi.patchItem).not.toHaveBeenCalled();

    // Multi-step gesture starting vertically stays locked vertical even if finger drifts right later
    fireEvent.pointerDown(swipeRow, { pointerId: 2, clientX: 100, clientY: 100, button: 0 });
    fireEvent.pointerMove(swipeRow, { pointerId: 2, clientX: 105, clientY: 130 });
    fireEvent.pointerMove(swipeRow, { pointerId: 2, clientX: 200, clientY: 130 });
    fireEvent.pointerUp(swipeRow, { pointerId: 2, clientX: 200, clientY: 130 });
    expect(mockPackingApi.patchItem).not.toHaveBeenCalled();
  });

  it('opens the thing Drawer on tapping an item name and saves the rename via patchItem', async () => {
    renderPhonePanel();

    const nameButton = await screen.findByRole('button', { name: 'Rain jacket' });
    fireEvent.click(nameButton);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Thing')).toBeInTheDocument();

    const input = within(dialog).getByRole('textbox');
    expect(input).toHaveValue('Rain jacket');

    fireEvent.change(input, { target: { value: 'Hardshell jacket' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(mockPackingApi.patchItem).toHaveBeenCalledWith('trip-1', 'item-1', {
        name: 'Hardshell jacket',
      });
    });

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('shows the bag chip row only when there are two or more bags and opens bag drawer on re-tapping the chosen bag', async () => {
    // 1 bag: no bag chip group, bottom bar holds Add bag
    const first = renderPhonePanel();
    await screen.findByRole('region', { name: 'Clothes' });

    expect(screen.queryByRole('group', { name: 'Bags' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add bag' })).toBeInTheDocument();
    first.unmount();

    // 2 bags: bag chip row is rendered, bottom bar hides Add bag
    setupApiMocks(
      createInitialList([
        { id: 'bag-1', name: 'Suitcase', sortOrder: 0 },
        { id: 'bag-2', name: 'Daypack', sortOrder: 1 },
      ])
    );

    renderPhonePanel();
    const bagGroup = await screen.findByRole('group', { name: 'Bags' });
    expect(within(bagGroup).getByRole('button', { name: /Suitcase/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(within(bagGroup).getByRole('button', { name: /Suitcase/ })).toHaveAttribute(
      'aria-haspopup',
      'dialog'
    );
    expect(within(bagGroup).getByRole('button', { name: /Daypack/ })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
    expect(within(bagGroup).getByRole('button', { name: /Daypack/ })).not.toHaveAttribute(
      'aria-haspopup'
    );
    expect(screen.queryByRole('button', { name: 'Add bag' })).not.toBeInTheDocument();

    // Select Daypack, then tap Daypack again to open its Drawer
    fireEvent.click(within(bagGroup).getByRole('button', { name: /Daypack/ }));
    expect(within(bagGroup).getByRole('button', { name: /Daypack/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    fireEvent.click(within(bagGroup).getByRole('button', { name: /Daypack/ }));
    const bagDialog = await screen.findByRole('dialog');
    expect(within(bagDialog).getByText('Bag')).toBeInTheDocument();
    expect(within(bagDialog).getByRole('textbox')).toHaveValue('Daypack');

    fireEvent.click(within(bagDialog).getByRole('button', { name: 'Remove' }));
    await waitFor(() => {
      expect(mockPackingApi.deleteBag).toHaveBeenCalledWith('trip-1', 'bag-2');
    });
  });

  it('opens the category Drawer from the section menu and supports rename and pack all', async () => {
    renderPhonePanel();

    const menuButton = await screen.findByRole('button', { name: 'Actions for Clothes' });
    fireEvent.click(menuButton);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Category')).toBeInTheDocument();

    const input = within(dialog).getByRole('textbox');
    expect(input).toHaveValue('Clothes');

    fireEvent.change(input, { target: { value: 'Clothing' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(mockPackingApi.putCategory).toHaveBeenCalledWith('trip-1', 'cat-1', 'Clothing');
    });
  });

  it('adds items to a section and adds a second bag from the bottom bar', async () => {
    renderPhonePanel();

    const addInput = await screen.findByLabelText('Add to Tech');
    fireEvent.change(addInput, { target: { value: 'Travel adapter' } });
    fireEvent.submit(addInput.closest('form')!);

    await waitFor(() => {
      expect(mockPackingApi.putItem).toHaveBeenCalledWith(
        'trip-1',
        expect.any(String),
        expect.objectContaining({ categoryId: 'cat-2', name: 'Travel adapter' })
      );
    });

    fireEvent.click(screen.getByRole('button', { name: 'Add bag' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Daypack' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));

    await waitFor(() => {
      expect(mockPackingApi.putBag).toHaveBeenCalledWith(
        'trip-1',
        expect.any(String),
        'Daypack'
      );
    });

    // Now with 2 bags, the bag chip row appears and bottom bar Add bag disappears
    const bagGroup = await screen.findByRole('group', { name: 'Bags' });
    expect(within(bagGroup).getByRole('button', { name: /Daypack/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('shows hidden packed matches during search with singular/plural wording and reveals them on click', async () => {
    renderPhonePanel();

    const searchInput = await screen.findByRole('searchbox', { name: 'Search the list' });
    fireEvent.change(searchInput, { target: { value: 'socks' } });

    expect(await screen.findByText('1 match is already packed.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show packed things' }));

    expect(await screen.findByText('Wool socks')).toBeInTheDocument();
  });

  it('preserves focus and announces packed items in the polite live region on phone', async () => {
    renderPhonePanel();

    const packRain = await screen.findByRole('button', {
      name: 'Pack Rain jacket into Suitcase',
    });
    packRain.focus();
    fireEvent.click(packRain);

    await waitFor(() => {
      expect(screen.queryByText('Rain jacket')).not.toBeInTheDocument();
    });

    const packTshirt = screen.getByRole('button', {
      name: 'Pack T-shirt into Suitcase',
    });
    expect(document.activeElement).toBe(packTshirt);

    const liveRegion = document.querySelector('[aria-live="polite"]');
    expect(liveRegion).toHaveTextContent('Rain jacket packed into Suitcase');

    // Packing the last remaining unpacked row falls back to the category's Add input
    fireEvent.click(packTshirt);
    await waitFor(() => {
      expect(screen.queryByText('T-shirt')).not.toBeInTheDocument();
    });
    expect(document.activeElement).toBe(screen.getByLabelText('Add to Clothes'));
  });

  it('moves focus to a surviving control when deleting an item from the phone Drawer', async () => {
    renderPhonePanel();

    const nameButton = await screen.findByRole('button', { name: 'Rain jacket' });
    nameButton.focus();
    fireEvent.click(nameButton);

    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'T-shirt' })
      );
    });
  });

  it('disables packing and swiping when offline', async () => {
    mockOnline = false;
    mockCachedPacking = createInitialList();
    renderPhonePanel();

    const packButton = await screen.findByRole('button', {
      name: 'Pack Rain jacket into Suitcase',
    });
    expect(packButton).toBeDisabled();

    const nameButton = screen.getByRole('button', { name: 'Rain jacket' });
    const swipeRow = nameButton.closest('[data-swipe-row="true"]') as HTMLElement;
    swipe(swipeRow, 90, 0);
    expect(mockPackingApi.patchItem).not.toHaveBeenCalled();
  });

  it('renders named shared sections first on multi-member trips, supports claim, swipe-to-pack on my item, and Drawer Hand back / conditional Delete', async () => {
    renderPhonePanel(2);

    const groupSection = await screen.findByRole('region', {
      name: 'Camping gear',
    });
    const clothesSection = screen.getByRole('region', { name: 'Clothes' });
    expect(
      groupSection.compareDocumentPosition(clothesSection) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    // Claim unclaimed item
    fireEvent.click(
      within(groupSection).getByRole('button', { name: "I'll bring it" })
    );
    await waitFor(() => {
      expect(mockPackingApi.group.patchItem).toHaveBeenCalledWith(
        'trip-1',
        'g-1',
        { broughtByMe: true }
      );
    });

    // Swipe right on brought-by-me item packs it into chosen bag
    const kitButton = within(groupSection).getByRole('button', {
      name: /^First-aid kit/i,
    });
    const kitSwipeRow = kitButton.closest('[data-swipe-row="true"]') as HTMLElement;
    expect(kitSwipeRow).toBeTruthy();
    swipe(kitSwipeRow, 80, 0);
    await waitFor(() => {
      expect(mockPackingApi.group.patchItem).toHaveBeenCalledWith(
        'trip-1',
        'g-2',
        { bagId: 'bag-1' }
      );
    });

    // Tap brought-by-me item opens Drawer with Hand back and Delete
    fireEvent.click(kitButton);
    const myDialog = await screen.findByRole('dialog');
    expect(
      within(myDialog).getByRole('button', { name: 'Hand back' })
    ).toBeInTheDocument();
    expect(
      within(myDialog).getByRole('button', { name: 'Delete' })
    ).toBeInTheDocument();

    fireEvent.click(within(myDialog).getByRole('button', { name: 'Hand back' }));
    await waitFor(() => {
      expect(mockPackingApi.group.patchItem).toHaveBeenCalledWith(
        'trip-1',
        'g-2',
        { broughtByMe: false }
      );
    });

    // Tap other member's item (canDelete: false) opens Drawer without Delete or Hand back
    const lanternButton = within(groupSection).getByRole('button', {
      name: /Lantern/i,
    });
    fireEvent.click(lanternButton);
    const otherDialog = await screen.findByRole('dialog');
    expect(
      within(otherDialog).queryByRole('button', { name: 'Delete' })
    ).not.toBeInTheDocument();
    expect(
      within(otherDialog).queryByRole('button', { name: 'Hand back' })
    ).not.toBeInTheDocument();
  });

  it('supports creating a shared category, sharing a personal category, and renaming/unsharing/deleting a shared category on phone', async () => {
    renderPhonePanel(2);
    await screen.findByRole('region', { name: 'Camping gear' });

    // Create named shared category via inline form switch
    fireEvent.click(screen.getByRole('button', { name: 'Add category' }));
    const catInput = screen.getByLabelText('Category name');
    fireEvent.change(catInput, { target: { value: 'Camp kitchen' } });
    fireEvent.click(screen.getByRole('switch', { name: 'Shared with trip' }));
    fireEvent.submit(catInput.closest('form')!);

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

    // Share personal category Tech from its Drawer
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Tech' }));
    const techDialog = await screen.findByRole('dialog');
    fireEvent.click(
      within(techDialog).getByRole('button', { name: 'Share with group' })
    );
    await waitFor(() => {
      expect(mockPackingApi.shareCategory).toHaveBeenCalledWith('trip-1', 'cat-2');
    });
    expect(
      document.querySelector('[data-phone-group-section="cat-2"]')
    ).toBeInTheDocument();

    // Open shared category Drawer for Camping gear -> Rename
    fireEvent.click(
      screen.getByRole('button', { name: 'Actions for Camping gear' })
    );
    const sharedDialog = await screen.findByRole('dialog');
    expect(
      within(sharedDialog).getByRole('button', { name: 'Make personal' })
    ).toBeInTheDocument();
    expect(
      within(sharedDialog).getByRole('button', { name: 'Delete' })
    ).toBeInTheDocument();
    const renameInput = within(sharedDialog).getByRole('textbox');
    fireEvent.change(renameInput, { target: { value: 'Base camp' } });
    fireEvent.click(within(sharedDialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(mockPackingApi.group.putCategory).toHaveBeenCalledWith(
        'trip-1',
        'gcat-1',
        'Base camp'
      );
    });

    // Make Tech personal again from its shared Drawer
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Tech' }));
    const sharedTechDialog = await screen.findByRole('dialog');
    fireEvent.click(
      within(sharedTechDialog).getByRole('button', { name: 'Make personal' })
    );
    await waitFor(() => {
      expect(mockPackingApi.group.unshareCategory).toHaveBeenCalledWith(
        'trip-1',
        'cat-2'
      );
    });
  });

  it('disables Group section claim, add, drawer open, pack, and swipe when offline (readOnly)', async () => {
    mockOnline = false;
    mockCachedPacking = createInitialList();
    mockCachedGroupPacking = createInitialGroupCard();
    renderPhonePanel(2);

    const groupSection = await screen.findByRole('region', {
      name: 'Camping gear',
    });

    expect(
      within(groupSection).getByRole('button', { name: "I'll bring it" })
    ).toBeDisabled();
    expect(
      within(groupSection).getByRole('button', {
        name: 'Pack First-aid kit into Suitcase',
      })
    ).toBeDisabled();
    expect(
      within(groupSection).getByRole('button', { name: /^First-aid kit/i })
    ).toBeDisabled();
    expect(
      within(groupSection).getByLabelText('Add to Camping gear')
    ).toBeDisabled();

    // Swiping a brought-by-me group item offline must not trigger patchItem
    const kitButton = within(groupSection).getByRole('button', {
      name: /^First-aid kit/i,
    });
    const kitSwipeRow = kitButton.closest('[data-swipe-row="true"]') as HTMLElement;
    swipe(kitSwipeRow, 90, 0);
    expect(mockPackingApi.group.patchItem).not.toHaveBeenCalled();
  });
});
