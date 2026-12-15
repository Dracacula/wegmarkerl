import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DndContext } from '@dnd-kit/core';
import '@/i18n';
import i18n from '@/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';
import type { GroupPackingCategoryDto } from '@/lib/types';
import { GroupPackingCard, type GroupPackingCardProps } from './GroupPackingCard';

function makeCategory(
  overrides: Partial<GroupPackingCategoryDto> = {}
): GroupPackingCategoryDto {
  return {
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
        broughtByUserId: 'user-me',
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
        name: 'Tent',
        broughtByUserId: 'user-me',
        broughtByDisplayName: 'Alex',
        isBroughtByMe: true,
        isPacked: true,
        bagId: 'bag-1',
        sortOrder: 2,
        canDelete: true,
      },
      {
        id: 'g-4',
        categoryId: 'gcat-1',
        name: 'Lantern',
        broughtByUserId: 'user-other',
        broughtByDisplayName: 'Samira Weber',
        isBroughtByMe: false,
        isPacked: true,
        bagId: null,
        sortOrder: 3,
        canDelete: false,
      },
    ],
    ...overrides,
  };
}

function renderCard(props: Partial<GroupPackingCardProps> = {}) {
  const defaultProps: GroupPackingCardProps = {
    category: makeCategory(),
    query: '',
    isOpen: true,
    chosenBagName: 'Suitcase',
    bagsById: new Map([
      ['bag-1', 'Suitcase'],
      ['bag-2', 'Daypack'],
    ]),
    showBagNames: true,
    readOnly: false,
    onToggleOpen: vi.fn(),
    onRenameCategory: vi.fn(),
    onUnshareCategory: vi.fn(),
    onDeleteCategory: vi.fn(),
    onAddItem: vi.fn(),
    onRenameItem: vi.fn(),
    onClaimItem: vi.fn(),
    onHandBackItem: vi.fn(),
    onPackItem: vi.fn(),
    onUnpackItem: vi.fn(),
    onDeleteItem: vi.fn(),
    ...props,
  };

  return {
    props: defaultProps,
    ...render(
      <ThemeProvider>
        <DndContext>
          <GroupPackingCard {...defaultProps} />
        </DndContext>
      </ThemeProvider>
    ),
  };
}

describe('GroupPackingCard', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('renders custom category name, Shared badge, row states, and never hides packed items', () => {
    renderCard();

    expect(screen.getByText('Camping gear')).toBeInTheDocument();
    expect(screen.getByText('Shared')).toBeInTheDocument();
    expect(screen.getByText('1 still open')).toBeInTheDocument();

    // Unclaimed row
    const stoveRow = screen
      .getByRole('button', { name: 'Camping stove' })
      .closest('[data-group-item-row="g-1"]') as HTMLElement;
    expect(within(stoveRow).getByText('Nobody yet')).toBeInTheDocument();
    expect(
      within(stoveRow).getByRole('button', { name: "I'll bring it" })
    ).toBeInTheDocument();
    expect(
      within(stoveRow).getByRole('button', { name: 'Delete Camping stove' })
    ).toBeInTheDocument();

    // Brought-by-me unpacked row
    const kitRow = screen
      .getByRole('button', { name: 'First-aid kit' })
      .closest('[data-group-item-row="g-2"]') as HTMLElement;
    expect(within(kitRow).getByText('You')).toBeInTheDocument();
    expect(
      within(kitRow).getByRole('button', { name: 'Pack First-aid kit into Suitcase' })
    ).toBeInTheDocument();
    expect(
      within(kitRow).getByRole('button', { name: 'Hand back' })
    ).toBeInTheDocument();

    // Brought-by-me packed row (never hidden, shows bag name chip and Take out)
    const tentRow = screen
      .getByRole('button', { name: 'Tent' })
      .closest('[data-group-item-row="g-3"]') as HTMLElement;
    expect(within(tentRow).getByText('You')).toBeInTheDocument();
    expect(within(tentRow).getByText('Suitcase')).toBeInTheDocument();
    expect(
      within(tentRow).getByRole('button', { name: 'Take Tent out' })
    ).toBeInTheDocument();

    // Brought-by-other packed row (never hidden, no claim/takeover button, no Delete when canDelete=false)
    const lanternRow = screen
      .getByRole('button', { name: 'Lantern' })
      .closest('[data-group-item-row="g-4"]') as HTMLElement;
    expect(within(lanternRow).getByText('Samira Weber')).toBeInTheDocument();
    expect(within(lanternRow).getByText('Packed')).toBeInTheDocument();
    expect(
      within(lanternRow).queryByRole('button', { name: "I'll bring it" })
    ).not.toBeInTheDocument();
    expect(
      within(lanternRow).queryByRole('button', { name: 'Hand back' })
    ).not.toBeInTheDocument();
    expect(
      within(lanternRow).queryByRole('button', { name: 'Delete Lantern' })
    ).not.toBeInTheDocument();
  });

  it('invokes claim, hand back, pack, unpack, delete, and add callbacks with categoryId', () => {
    const { props } = renderCard();

    fireEvent.click(screen.getByRole('button', { name: "I'll bring it" }));
    expect(props.onClaimItem).toHaveBeenCalledWith('g-1');

    fireEvent.click(
      screen.getByRole('button', { name: 'Pack First-aid kit into Suitcase' })
    );
    expect(props.onPackItem).toHaveBeenCalledWith('g-2');

    fireEvent.click(screen.getByRole('button', { name: 'Take Tent out' }));
    expect(props.onUnpackItem).toHaveBeenCalledWith('g-3');

    const kitRow = screen
      .getByRole('button', { name: 'First-aid kit' })
      .closest('[data-group-item-row="g-2"]') as HTMLElement;
    fireEvent.click(within(kitRow).getByRole('button', { name: 'Hand back' }));
    expect(props.onHandBackItem).toHaveBeenCalledWith('g-2');

    fireEvent.click(
      screen.getByRole('button', { name: 'Delete Camping stove' })
    );
    expect(props.onDeleteItem).toHaveBeenCalledWith('g-1');

    const addInput = screen.getByLabelText('Add to Camping gear');
    fireEvent.change(addInput, { target: { value: '  Power strip  ' } });
    fireEvent.submit(addInput.closest('form')!);
    expect(props.onAddItem).toHaveBeenCalledWith('gcat-1', 'Power strip');
    expect(addInput).toHaveValue('');
  });

  it('supports category menu Rename, Make personal, and Delete category, respecting canDelete', async () => {
    const { props, rerender } = renderCard({
      category: makeCategory({ canDelete: true }),
    });

    const menuTrigger = screen.getByRole('button', {
      name: 'Actions for Camping gear',
    });

    // Open menu -> Rename
    fireEvent.keyDown(menuTrigger, { key: 'Enter' });
    const renameItem = await screen.findByRole('menuitem', { name: 'Rename' });
    fireEvent.click(renameItem);

    const titleInput = await screen.findByLabelText('Category name');
    expect(titleInput).toHaveValue('Camping gear');
    fireEvent.change(titleInput, { target: { value: 'Base camp' } });
    fireEvent.keyDown(titleInput, { key: 'Enter' });
    expect(props.onRenameCategory).toHaveBeenCalledWith('gcat-1', 'Base camp');

    // Open menu -> Make personal
    fireEvent.keyDown(menuTrigger, { key: 'Enter' });
    const makePersonalItem = await screen.findByRole('menuitem', {
      name: 'Make personal',
    });
    fireEvent.click(makePersonalItem);
    expect(props.onUnshareCategory).toHaveBeenCalledWith('gcat-1');

    // Open menu -> Delete category
    fireEvent.keyDown(menuTrigger, { key: 'Enter' });
    const deleteItem = await screen.findByRole('menuitem', {
      name: 'Delete category',
    });
    fireEvent.click(deleteItem);
    expect(props.onDeleteCategory).toHaveBeenCalledWith('gcat-1');

    // When canDelete is false the member may not rename, unshare or delete the category
    // (the server refuses it), so the actions menu is not offered at all.
    rerender(
      <ThemeProvider>
        <DndContext>
          <GroupPackingCard
            {...props}
            category={makeCategory({ canDelete: false })}
          />
        </DndContext>
      </ThemeProvider>
    );

    expect(
      screen.queryByRole('button', { name: 'Actions for Camping gear' })
    ).not.toBeInTheDocument();
  });

  it('does not offer inline rename for items the member may not manage', () => {
    const { props } = renderCard();

    // g-4 (Lantern) has canDelete: false -> name is not editable.
    const lantern = screen.getByRole('button', { name: 'Lantern' });
    expect(lantern).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(lantern);
    expect(screen.queryByLabelText('Thing name')).not.toBeInTheDocument();
    expect(props.onRenameItem).not.toHaveBeenCalled();

    // Rows the member may manage stay editable.
    const stove = screen.getByRole('button', { name: 'Camping stove' });
    expect(stove).not.toHaveAttribute('aria-disabled');
    fireEvent.click(stove);
    expect(screen.getByLabelText('Thing name')).toBeInTheDocument();
  });

  it('supports inline rename: Enter saves, Escape cancels, blur saves', () => {
    const { props } = renderCard();

    // Enter saves
    fireEvent.click(screen.getByRole('button', { name: 'Camping stove' }));
    const input = screen.getByLabelText('Thing name');
    expect(input).toHaveValue('Camping stove');
    fireEvent.change(input, { target: { value: 'Gas stove' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(props.onRenameItem).toHaveBeenCalledWith('g-1', 'Gas stove');

    // Escape cancels without calling rename
    vi.mocked(props.onRenameItem).mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'First-aid kit' }));
    const input2 = screen.getByLabelText('Thing name');
    fireEvent.change(input2, { target: { value: 'Typo' } });
    fireEvent.keyDown(input2, { key: 'Escape' });
    expect(props.onRenameItem).not.toHaveBeenCalled();

    // Blur saves
    fireEvent.click(screen.getByRole('button', { name: 'Tent' }));
    const input3 = screen.getByLabelText('Thing name');
    fireEvent.change(input3, { target: { value: '2-person tent' } });
    fireEvent.blur(input3);
    expect(props.onRenameItem).toHaveBeenCalledWith('g-3', '2-person tent');
  });

  it('shows ranked preview when collapsed (3 items + more) and shows all matches when searching', () => {
    const { rerender, props } = renderCard({ isOpen: false });

    const listItems = screen.getAllByRole('listitem');
    // 3 ranked preview items + "and 1 more"
    expect(listItems).toHaveLength(4);
    expect(listItems[0]).toHaveTextContent('Camping stove');
    expect(listItems[0]).toHaveTextContent('Nobody yet');
    expect(listItems[1]).toHaveTextContent('First-aid kit');
    expect(listItems[1]).toHaveTextContent('You');
    expect(listItems[2]).toHaveTextContent('Tent');
    expect(listItems[2]).toHaveTextContent('You, packed');
    expect(listItems[3]).toHaveTextContent('and 1 more');

    // Search filters and shows matching packed item even while collapsed
    rerender(
      <ThemeProvider>
        <DndContext>
          <GroupPackingCard {...props} isOpen={false} query="lantern" />
        </DndContext>
      </ThemeProvider>
    );

    const searchItems = screen.getAllByRole('listitem');
    expect(searchItems).toHaveLength(1);
    expect(searchItems[0]).toHaveTextContent('Lantern');
    expect(searchItems[0]).toHaveTextContent('Samira Weber, packed');
  });

  it('shows All covered when every item has a bringer, and 0 + empty message when empty', () => {
    const { rerender, props } = renderCard({
      isOpen: false,
      category: makeCategory({
        items: makeCategory().items.slice(1),
        unclaimedCount: 0,
      }),
    });

    expect(screen.getByText('All covered')).toBeInTheDocument();

    rerender(
      <ThemeProvider>
        <DndContext>
          <GroupPackingCard
            {...props}
            isOpen={false}
            category={makeCategory({ items: [], unclaimedCount: 0 })}
          />
        </DndContext>
      </ThemeProvider>
    );

    expect(screen.getByText('0')).toBeInTheDocument();
    expect(screen.getByText('Nothing for the group yet')).toBeInTheDocument();
  });

  it('restores focus to the row rename button on inline rename Enter and Escape, but not on blur', async () => {
    const { props } = renderCard();

    // Enter saves and restores focus to g-1 rename button
    const stoveBtn = screen.getByRole('button', { name: 'Camping stove' });
    fireEvent.click(stoveBtn);
    const input = screen.getByLabelText('Thing name');
    fireEvent.change(input, { target: { value: 'Gas stove' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(props.onRenameItem).toHaveBeenCalledWith('g-1', 'Gas stove');
    await waitFor(() => {
      expect(document.activeElement).toBe(
        document.querySelector(
          '[data-group-item-id="g-1"][data-group-item-action="rename"]'
        )
      );
    });

    // Escape cancels and restores focus to g-2 rename button
    const kitBtn = screen.getByRole('button', { name: 'First-aid kit' });
    fireEvent.click(kitBtn);
    const input2 = screen.getByLabelText('Thing name');
    fireEvent.keyDown(input2, { key: 'Escape' });
    await waitFor(() => {
      expect(document.activeElement).toBe(
        document.querySelector(
          '[data-group-item-id="g-2"][data-group-item-action="rename"]'
        )
      );
    });

    // Blur saves without stealing focus back to the rename button
    const addInput = screen.getByLabelText('Add to Camping gear');
    const tentBtn = screen.getByRole('button', { name: 'Tent' });
    fireEvent.click(tentBtn);
    const input3 = screen.getByLabelText('Thing name');
    addInput.focus();
    fireEvent.blur(input3);
    await new Promise((resolve) => setTimeout(resolve, 25));
    expect(document.activeElement).toBe(addInput);
  });

  it('restores focus to neighbor rename button when deleting adjacent to a non-deletable row', async () => {
    const initial = makeCategory();
    const { rerender, props } = renderCard({ category: initial });

    // g-3 (Tent) is right before g-4 (Lantern, canDelete: false)
    const deleteTent = screen.getByRole('button', { name: 'Delete Tent' });
    deleteTent.focus();
    fireEvent.click(deleteTent);
    expect(props.onDeleteItem).toHaveBeenCalledWith('g-3');

    const afterDelete: GroupPackingCategoryDto = {
      ...initial,
      items: initial.items.filter((i) => i.id !== 'g-3'),
    };
    rerender(
      <ThemeProvider>
        <DndContext>
          <GroupPackingCard {...props} category={afterDelete} />
        </DndContext>
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(document.activeElement).toBe(
        document.querySelector(
          '[data-group-item-id="g-4"][data-group-item-action="rename"]'
        )
      );
    });
  });

  it('disables mutations when readOnly and cancels active inline rename if readOnly flips true', () => {
    const { rerender, props } = renderCard({ readOnly: false });

    // Start editing Camping stove
    fireEvent.click(screen.getByRole('button', { name: 'Camping stove' }));
    const editInput = screen.getByLabelText('Thing name');
    fireEvent.change(editInput, { target: { value: 'Unsaved edit' } });

    // Drop offline (readOnly flips to true) mid-edit
    rerender(
      <ThemeProvider>
        <DndContext>
          <GroupPackingCard {...props} readOnly={true} />
        </DndContext>
      </ThemeProvider>
    );

    expect(screen.queryByLabelText('Thing name')).not.toBeInTheDocument();
    expect(props.onRenameItem).not.toHaveBeenCalled();

    // All mutation controls disabled / delete hidden
    expect(screen.getByRole('button', { name: 'Camping stove' })).toBeDisabled();
    expect(screen.getByRole('button', { name: "I'll bring it" })).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Pack First-aid kit into Suitcase' })
    ).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Take Tent out' })).toBeDisabled();
    expect(screen.getAllByRole('button', { name: 'Hand back' })[0]).toBeDisabled();
    expect(screen.getByLabelText('Add to Camping gear')).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Actions for Camping gear' })
    ).toBeDisabled();
    expect(
      screen.queryByRole('button', { name: 'Delete Camping stove' })
    ).not.toBeInTheDocument();
  });
});
