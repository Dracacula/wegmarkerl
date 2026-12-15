import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import '@/i18n';
import i18n from '@/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { ToastProvider } from '@/components/ui';
import { ApiError } from '@/lib/api';
import type {
  FillCategoryDto,
  PackingListDto,
  PackingSourcesDto,
} from '@/lib/types';
import { FillDialog } from './FillDialog';
import { PackingPanel } from './PackingPanel';

let mockOnline = true;

vi.mock('@/lib/offline', () => ({
  useOnlineStatus: () => mockOnline,
  cachePackingForOffline: vi.fn(async () => {}),
  getCachedPacking: vi.fn(async () => null),
  cacheGroupPackingForOffline: vi.fn(async () => {}),
  getCachedGroupPacking: vi.fn(async () => null),
}));

const mockPackingApi = vi.hoisted(() => ({
  get: vi.fn(),
  putCategory: vi.fn(),
  packCategory: vi.fn(),
  deleteCategory: vi.fn(),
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

function makeCurrentList(withItems = true): PackingListDto {
  return {
    id: 'list-1',
    bags: [{ id: 'bag-1', name: 'Suitcase', sortOrder: 0 }],
    categories: withItems
      ? [
          {
            id: 'cat-1',
            name: 'Clothes',
            sortOrder: 0,
            items: [
              {
                id: 'item-1',
                categoryId: 'cat-1',
                name: 'Rain jacket',
                bagId: null,
                sortOrder: 0,
              },
            ],
          },
        ]
      : [],
    packedCount: 0,
    totalCount: withItems ? 1 : 0,
  };
}

function makeSources(): PackingSourcesDto {
  return {
    savedLists: [
      {
        id: 'saved-1',
        title: 'Summer hiking',
        startDate: null,
        endDate: null,
        itemCount: 8,
      },
      {
        id: 'saved-2',
        title: 'City weekend',
        startDate: null,
        endDate: null,
        itemCount: 5,
      },
    ],
    trips: [
      {
        id: 'trip-old-1',
        title: 'Dolomites',
        startDate: '2025-07-04',
        endDate: '2025-07-11',
        itemCount: 12,
      },
    ],
  };
}

function renderFillDialog(
  options: { list?: PackingListDto; onOpenChange?: (open: boolean) => void } = {}
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const list = options.list ?? makeCurrentList();
  queryClient.setQueryData(['packing', 'trip-1'], list);
  const onOpenChange = options.onOpenChange ?? vi.fn();

  const result = render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ToastProvider>
          <MemoryRouter>
            <FillDialog
              tripId="trip-1"
              open
              onOpenChange={onOpenChange}
              list={list}
            />
          </MemoryRouter>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );

  return { ...result, queryClient, onOpenChange };
}

describe('FillDialog', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
    mockOnline = true;
    vi.clearAllMocks();
    mockPackingApi.sources.mockResolvedValue(makeSources());
    mockPackingApi.get.mockResolvedValue(makeCurrentList());
  });

  it('renders sources in two groups (Saved lists and Earlier trips) with counts and dates', async () => {
    renderFillDialog();

    expect(await screen.findByText('Summer hiking')).toBeInTheDocument();
    expect(screen.getByText('Saved lists')).toBeInTheDocument();
    expect(screen.getByText('Earlier trips')).toBeInTheDocument();
    expect(screen.getByText('8 things')).toBeInTheDocument();
    expect(screen.getByText('City weekend')).toBeInTheDocument();
    expect(screen.getByText('Dolomites')).toBeInTheDocument();
    expect(screen.getByText('12 things')).toBeInTheDocument();
    expect(screen.getByText(/2025/)).toBeInTheDocument();
  });

  it('fetches preview on source selection, renders states with notes, disables OnList, and keeps user unticks when adding another source', async () => {
    const firstPreview: FillCategoryDto[] = [
      {
        name: 'Clothes',
        items: [
          { name: 'Wool socks', state: 'New', sourceCount: 1 },
          { name: 'Rain jacket', state: 'OnList', sourceCount: 1 },
          { name: 'Sun hat', state: 'Dismissed', sourceCount: 1 },
        ],
      },
    ];
    const combinedPreview: FillCategoryDto[] = [
      {
        name: 'Clothes',
        items: [
          { name: 'Wool socks', state: 'New', sourceCount: 2 },
          { name: 'Rain jacket', state: 'OnList', sourceCount: 2 },
          { name: 'Sun hat', state: 'Dismissed', sourceCount: 1 },
        ],
      },
      {
        name: 'Tech',
        items: [{ name: 'Headlamp', state: 'New', sourceCount: 1 }],
      },
    ];

    mockPackingApi.preview.mockImplementation(async (_tripId, body) => {
      if (body.sourceTripIds.length > 0) return combinedPreview;
      return firstPreview;
    });

    renderFillDialog();

    const summerCheckbox = await screen.findByRole('checkbox', { name: /summer hiking/i });
    fireEvent.click(summerCheckbox);

    const socksCheckbox = await screen.findByRole('checkbox', { name: /wool socks/i });
    const jacketCheckbox = screen.getByRole('checkbox', { name: /rain jacket/i });
    const hatCheckbox = screen.getByRole('checkbox', { name: /sun hat/i });

    expect(socksCheckbox).toBeChecked();
    expect(jacketCheckbox).toBeDisabled();
    expect(jacketCheckbox).not.toBeChecked();
    expect(hatCheckbox).not.toBeChecked();
    expect(screen.getByText(/already on your list/i)).toBeInTheDocument();
    expect(screen.getByText(/you deleted this/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /add 1 thing$/i })).toBeEnabled();

    // User unticks Wool socks
    fireEvent.click(socksCheckbox);
    expect(socksCheckbox).not.toBeChecked();
    expect(screen.getByRole('button', { name: /add 0 things/i })).toBeDisabled();

    // Tick a second source (Dolomites) -> preview refetches and keeps Wool socks unticked
    fireEvent.click(screen.getByRole('checkbox', { name: /dolomites/i }));

    const headlampCheckbox = await screen.findByRole('checkbox', { name: /headlamp/i });
    expect(headlampCheckbox).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /wool socks/i })).not.toBeChecked();
    expect(screen.getAllByText(/on 2 lists/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('button', { name: /add 1 thing$/i })).toBeEnabled();
  });

  it('calls importList with one category entry per group and fresh ids, closes dialog, and Undo calls undoImport with returned ids', async () => {
    const previewData: FillCategoryDto[] = [
      {
        name: 'Clothes',
        items: [
          { name: 'Wool socks', state: 'New', sourceCount: 1 },
          { name: 'Rain jacket', state: 'OnList', sourceCount: 1 },
        ],
      },
      {
        name: 'Tech',
        items: [
          { name: 'Power bank', state: 'New', sourceCount: 1 },
          { name: 'USB cable', state: 'New', sourceCount: 1 },
        ],
      },
    ];
    mockPackingApi.preview.mockResolvedValue(previewData);

    const updatedList: PackingListDto = {
      ...makeCurrentList(),
      totalCount: 4,
    };
    mockPackingApi.importList.mockResolvedValue({
      list: updatedList,
      addedItemIds: ['added-1', 'added-2', 'added-3'],
      createdCategoryIds: ['created-cat-tech'],
    });
    mockPackingApi.undoImport.mockResolvedValue(makeCurrentList());

    const onOpenChange = vi.fn();
    const { queryClient } = renderFillDialog({ onOpenChange });

    fireEvent.click(await screen.findByRole('checkbox', { name: /summer hiking/i }));
    await screen.findByRole('checkbox', { name: /power bank/i });

    const addBtn = screen.getByRole('button', { name: /add 3 things/i });
    fireEvent.click(addBtn);

    await waitFor(() => {
      expect(mockPackingApi.importList).toHaveBeenCalledTimes(1);
    });

    const [tripIdArg, bodyArg] = mockPackingApi.importList.mock.calls[0];
    expect(tripIdArg).toBe('trip-1');
    expect(bodyArg.categories).toHaveLength(2);
    expect(bodyArg.categories[0].name).toBe('Clothes');
    expect(bodyArg.categories[0].id).toBeTruthy();
    expect(bodyArg.categories[0].items.map((i: { name: string }) => i.name)).toEqual([
      'Wool socks',
    ]);
    expect(bodyArg.categories[0].items[0].id).toBeTruthy();
    expect(bodyArg.categories[1].name).toBe('Tech');
    expect(bodyArg.categories[1].id).toBeTruthy();
    expect(bodyArg.categories[1].id).not.toBe(bodyArg.categories[0].id);
    expect(bodyArg.categories[1].items.map((i: { name: string }) => i.name)).toEqual([
      'Power bank',
      'USB cable',
    ]);

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(queryClient.getQueryData(['packing', 'trip-1'])).toEqual(updatedList);

    // Toast with Undo uses proper singular/plural wording
    expect(await screen.findByText(/added 3 things from 1 list$/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^undo$/i }));

    await waitFor(() => {
      expect(mockPackingApi.undoImport).toHaveBeenCalledWith('trip-1', {
        itemIds: ['added-1', 'added-2', 'added-3'],
        categoryIds: ['created-cat-tech'],
      });
    });
  });

  it('saves current list via Save this list as, handles 409 conflict with inline Replace sending replaceSavedListId, and disables form on empty list', async () => {
    mockPackingApi.saveAs
      .mockRejectedValueOnce(new ApiError(409, 'A saved list with that name already exists.'))
      .mockResolvedValueOnce({
        id: 'saved-1',
        name: 'Summer hiking',
        categoryCount: 1,
        itemCount: 1,
      });

    const { unmount } = renderFillDialog();
    await screen.findByText('Summer hiking');

    const saveInput = screen.getByLabelText(/save this list as/i);
    fireEvent.change(saveInput, { target: { value: 'Summer hiking' } });
    fireEvent.submit(saveInput.closest('form')!);

    await waitFor(() => {
      expect(mockPackingApi.saveAs).toHaveBeenCalledWith('trip-1', {
        name: 'Summer hiking',
      });
    });

    expect(await screen.findByText(/replace summer hiking\?/i)).toBeInTheDocument();
    const replaceBtn = screen.getByRole('button', { name: /^replace$/i });
    fireEvent.click(replaceBtn);

    await waitFor(() => {
      expect(mockPackingApi.saveAs).toHaveBeenLastCalledWith('trip-1', {
        name: 'Summer hiking',
        replaceSavedListId: 'saved-1',
      });
    });

    unmount();

    // Empty list disables the save-as form
    renderFillDialog({ list: makeCurrentList(false) });
    await screen.findByText('Summer hiking');
    expect(screen.getByLabelText(/save this list as/i)).toBeDisabled();
  });

  it('delays saved-list deletion so Undo restores without calling saveAs or deleteSavedList, and flushes on close or next delete', async () => {
    mockPackingApi.deleteSavedList.mockResolvedValue(undefined);

    const { rerender, queryClient, onOpenChange } = renderFillDialog();
    await screen.findByText('Summer hiking');

    // Select Summer hiking first to ensure delete also deselects it
    fireEvent.click(screen.getByRole('checkbox', { name: /summer hiking/i }));

    const deleteBtn = screen.getByRole('button', { name: /delete saved list summer hiking/i });
    fireEvent.click(deleteBtn);

    // Immediately hidden from the list and inline Undo banner shown, WITHOUT hitting API yet
    expect(screen.queryByRole('checkbox', { name: /summer hiking/i })).not.toBeInTheDocument();
    expect(mockPackingApi.deleteSavedList).not.toHaveBeenCalled();

    const deletedBanner = await screen.findByText(/deleted summer hiking/i);
    const undoBtn = within(deletedBanner.parentElement!).getByRole('button', {
      name: /^undo$/i,
    });
    fireEvent.click(undoBtn);

    // Restored immediately without saveAs or deleteSavedList
    expect(screen.getByRole('checkbox', { name: /summer hiking/i })).toBeInTheDocument();
    expect(mockPackingApi.saveAs).not.toHaveBeenCalled();
    expect(mockPackingApi.deleteSavedList).not.toHaveBeenCalled();

    // Deleting Summer hiking and then deleting City weekend flushes Summer hiking immediately
    fireEvent.click(screen.getByRole('button', { name: /delete saved list summer hiking/i }));
    expect(mockPackingApi.deleteSavedList).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /delete saved list city weekend/i }));
    await waitFor(() => {
      expect(mockPackingApi.deleteSavedList).toHaveBeenCalledWith('saved-1');
    });
    expect(mockPackingApi.deleteSavedList).not.toHaveBeenCalledWith('saved-2');

    // Closing the dialog flushes the second pending delete immediately
    rerender(
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <ToastProvider>
            <MemoryRouter>
              <FillDialog
                tripId="trip-1"
                open={false}
                onOpenChange={onOpenChange}
                list={makeCurrentList()}
              />
            </MemoryRouter>
          </ToastProvider>
        </ThemeProvider>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(mockPackingApi.deleteSavedList).toHaveBeenCalledWith('saved-2');
    });
    expect(mockPackingApi.saveAs).not.toHaveBeenCalled();
  });

  it('moves focus back to the save input after Save succeeds so Escape still closes FillDialog', async () => {
    mockPackingApi.saveAs.mockResolvedValue({
      id: 'saved-new',
      name: 'Alpine basics',
      categoryCount: 1,
      itemCount: 1,
    });

    const onOpenChange = vi.fn();
    renderFillDialog({ onOpenChange });
    await screen.findByText('Summer hiking');

    const saveInput = screen.getByLabelText(/save this list as/i);
    fireEvent.change(saveInput, { target: { value: 'Alpine basics' } });
    const saveBtn = screen.getByRole('button', { name: /^save$/i });
    saveBtn.focus();
    fireEvent.click(saveBtn);

    expect(await screen.findByText(/saved "alpine basics" \(1 thing\)/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(document.activeElement).toBe(saveInput);
    });

    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('disables Fill list in PackingPanel when offline and enables it when online', async () => {
    mockOnline = false;
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(['packing', 'trip-1'], makeCurrentList());

    const { unmount } = render(
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <ToastProvider>
            <MemoryRouter>
              <PackingPanel tripId="trip-1" tripTitle="Japan" />
            </MemoryRouter>
          </ToastProvider>
        </ThemeProvider>
      </QueryClientProvider>
    );

    const fillBtnOffline = await screen.findByRole('button', { name: /fill list/i });
    expect(fillBtnOffline).toBeDisabled();
    unmount();

    // Online enables Fill list and opens FillDialog
    mockOnline = true;
    const queryClient2 = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={queryClient2}>
        <ThemeProvider>
          <ToastProvider>
            <MemoryRouter>
              <PackingPanel tripId="trip-1" tripTitle="Japan" />
            </MemoryRouter>
          </ToastProvider>
        </ThemeProvider>
      </QueryClientProvider>
    );

    const fillBtnOnline = await screen.findByRole('button', { name: /fill list/i });
    expect(fillBtnOnline).toBeEnabled();
    fireEvent.click(fillBtnOnline);
    expect(await screen.findByText('Fill your packing list')).toBeInTheDocument();
  });
});
