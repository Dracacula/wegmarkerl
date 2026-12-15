import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { DndContext } from '@dnd-kit/core';
import '@/i18n';
import i18n from '@/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';
import type { PackingListDto } from '@/lib/types';
import { BagBar } from './BagBar';
import { PackingDock } from './PackingDock';

function makeList(bagCountNum: number): PackingListDto {
  const bags = Array.from({ length: bagCountNum }, (_, idx) => ({
    id: `bag-${idx + 1}`,
    name: idx === 0 ? 'Suitcase' : idx === 1 ? 'Daypack' : `Bag ${idx + 1}`,
    sortOrder: idx,
  }));

  return {
    id: 'list-1',
    bags,
    categories: [
      {
        id: 'cat-1',
        name: 'Clothes',
        sortOrder: 0,
        items: [
          { id: 'item-1', categoryId: 'cat-1', name: 'Rain jacket', bagId: 'bag-1', sortOrder: 0 },
          {
            id: 'item-2',
            categoryId: 'cat-1',
            name: 'Wool socks',
            bagId: bagCountNum > 1 ? 'bag-2' : null,
            sortOrder: 1,
          },
          { id: 'item-3', categoryId: 'cat-1', name: 'T-shirt', bagId: null, sortOrder: 2 },
        ],
      },
    ],
    packedCount: bagCountNum > 1 ? 2 : 1,
    totalCount: 3,
  };
}

function renderWithDnd(ui: React.ReactNode) {
  return render(
    <ThemeProvider>
      <DndContext>{ui}</DndContext>
    </ThemeProvider>
  );
}

describe('BagBar and PackingDock', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('with one bag: renders a single chip, omits Remove from menu, and dock omits Packing into', async () => {
    const list = makeList(1);
    const run = vi.fn();
    const onChoose = vi.fn();

    renderWithDnd(
      <>
        <BagBar
          list={list}
          chosenBagId="bag-1"
          onChoose={onChoose}
          run={run}
          disabled={false}
        />
        <PackingDock list={list} chosenBagId="bag-1" />
      </>
    );

    const chip = screen.getByRole('button', { name: /suitcase/i, pressed: true });
    expect(chip).toHaveTextContent('1');
    expect(screen.getByRole('complementary', { name: 'Packing summary' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Bags' })).toBeInTheDocument();

    const bagMenuBtn = screen.getByRole('button', { name: /actions for suitcase/i });
    fireEvent.keyDown(bagMenuBtn, { key: 'Enter' });

    expect(await screen.findByRole('menuitem', { name: /rename suitcase/i })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /remove suitcase/i })).not.toBeInTheDocument();

    expect(screen.getByText('1 of 3 packed')).toBeInTheDocument();
    expect(screen.queryByText(/packing into/i)).not.toBeInTheDocument();
  });

  it('with three bags: shows Packing into chosen bag and lets user switch bags', () => {
    const list = makeList(3);
    const onChoose = vi.fn();

    const { rerender } = renderWithDnd(
      <>
        <BagBar
          list={list}
          chosenBagId="bag-1"
          onChoose={onChoose}
          run={vi.fn()}
          disabled={false}
        />
        <PackingDock list={list} chosenBagId="bag-1" />
      </>
    );

    expect(screen.getByText(/packing into suitcase/i)).toBeInTheDocument();

    const daypackChip = screen.getByRole('button', { name: /daypack/i });
    expect(daypackChip).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(daypackChip);
    expect(onChoose).toHaveBeenCalledWith('bag-2');

    rerender(
      <ThemeProvider>
        <DndContext>
          <BagBar
            list={list}
            chosenBagId="bag-2"
            onChoose={onChoose}
            run={vi.fn()}
            disabled={false}
          />
          <PackingDock list={list} chosenBagId="bag-2" />
        </DndContext>
      </ThemeProvider>
    );

    expect(screen.getByRole('button', { name: /daypack/i, pressed: true })).toBeInTheDocument();
    expect(screen.getByText(/packing into daypack/i)).toBeInTheDocument();
  });

  it('Add bag submits a new bag on Enter and cancels cleanly on Escape', () => {
    const list = makeList(1);
    const run = vi.fn();
    const onChoose = vi.fn();

    renderWithDnd(
      <BagBar
        list={list}
        chosenBagId="bag-1"
        onChoose={onChoose}
        run={run}
        disabled={false}
      />
    );

    // Escape on empty chip calls nothing
    fireEvent.click(screen.getByRole('button', { name: /add bag/i }));
    const emptyInput = screen.getByLabelText(/bag name/i);
    fireEvent.keyDown(emptyInput, { key: 'Escape' });
    expect(run).not.toHaveBeenCalled();
    expect(screen.queryByLabelText(/bag name/i)).not.toBeInTheDocument();

    // Typing a name and Enter calls putBag with a new id
    fireEvent.click(screen.getByRole('button', { name: /add bag/i }));
    const input = screen.getByLabelText(/bag name/i);
    fireEvent.change(input, { target: { value: 'Carry-on' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'putBag',
        name: 'Carry-on',
      })
    );
    const createdId = run.mock.calls[0][0].id;
    expect(typeof createdId).toBe('string');
    expect(createdId.length).toBeGreaterThan(0);
    expect(onChoose).toHaveBeenCalledWith(createdId);
  });

  it('disables Add bag once there are 8 bags', () => {
    const list = makeList(8);
    renderWithDnd(
      <BagBar
        list={list}
        chosenBagId="bag-1"
        onChoose={vi.fn()}
        run={vi.fn()}
        disabled={false}
      />
    );

    expect(screen.getByRole('button', { name: /add bag/i })).toBeDisabled();
  });
});
