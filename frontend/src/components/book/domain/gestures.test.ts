import { describe, expect, it } from 'vitest';
import { decide, keyAction, type Input } from './gestures';

const input = (extra: Partial<Input>): Input => ({ pointer: 'mouse', target: 'item', dx: 0, dy: 0, pointers: 1, ...extra });

describe('decide', () => {
  it('a mouse or pen press on an unselected item only selects, however far it moves', () => {
    for (const pointer of ['mouse', 'pen'] as const) {
      expect(decide(input({ pointer }))).toBe('select');
      expect(decide(input({ pointer, dx: 5 }))).toBe('select');
      expect(decide(input({ pointer, dx: 40, dy: 3 }))).toBe('select');
    }
  });
  it('a finger on an unselected item: a tap selects, a swipe turns, any other move does nothing', () => {
    expect(decide(input({ pointer: 'touch' }))).toBe('select');
    expect(decide(input({ pointer: 'touch', dx: 5, dy: -5 }))).toBe('select');
    expect(decide(input({ pointer: 'touch', dx: 40, dy: 3 }))).toBe('turn');
    expect(decide(input({ pointer: 'touch', dx: 4, dy: 40 }))).toBe('none');
  });
  it('touch swipe on paper → turn; mostly vertical or short → none', () => {
    expect(decide(input({ pointer: 'touch', target: 'paper', dx: 30, dy: 4 }))).toBe('turn');
    expect(decide(input({ pointer: 'touch', target: 'paper', dx: 10, dy: 40 }))).toBe('none');
    expect(decide(input({ pointer: 'touch', target: 'paper', dx: 6 }))).toBe('none');
  });
  it('mouse on selected item → drag once past 3 px, select below', () => {
    expect(decide(input({ target: 'selected-item', dx: 5 }))).toBe('drag');
    expect(decide(input({ target: 'selected-item', dx: 1, dy: 2 }))).toBe('select');
  });
  it('touch on selected item → drag', () => {
    expect(decide(input({ pointer: 'touch', target: 'selected-item', dx: 6 }))).toBe('drag');
    expect(decide(input({ pointer: 'touch', target: 'selected-item' }))).toBe('select');
  });
  it('a tray item drags from 3 px with mouse and touch alike, and never turns the page', () => {
    for (const pointer of ['mouse', 'touch'] as const) {
      expect(decide(input({ pointer, target: 'tray', dx: 5 }))).toBe('drag');
      expect(decide(input({ pointer, target: 'tray', dx: 60, dy: 2 }))).toBe('drag');
      expect(decide(input({ pointer, target: 'tray', dx: 1 }))).toBe('none');
    }
  });
  it('two pointers on selected → pinch, elsewhere none', () => {
    expect(decide(input({ pointer: 'touch', target: 'selected-item', pointers: 2 }))).toBe('pinch');
    expect(decide(input({ pointer: 'touch', target: 'paper', pointers: 2, dx: 40 }))).toBe('none');
  });
  it('handles resize by default and rotate when asked', () => {
    expect(decide(input({ target: 'handle', dx: 6 }))).toBe('resize');
    expect(decide(input({ target: 'handle', dx: 6, handle: 'rotate' }))).toBe('rotate');
    expect(decide(input({ target: 'handle', dx: 1 }))).toBe('none');
  });
  it('mouse on paper turns past 8 px horizontal', () => {
    expect(decide(input({ target: 'paper', dx: 9 }))).toBe('turn');
    expect(decide(input({ target: 'paper', dx: 8 }))).toBe('none');
  });
});

describe('keyAction', () => {
  it('arrow keys nudge with selection, turn without', () => {
    expect(keyAction('ArrowLeft', true)).toBe('nudge');
    expect(keyAction('ArrowUp', true)).toBe('nudge');
    expect(keyAction('ArrowRight', false)).toBe('turn');
    expect(keyAction('PageDown', false)).toBe('turn');
    expect(keyAction('ArrowUp', false)).toBe('none');
    expect(keyAction('PageDown', true)).toBe('none');
    expect(keyAction('a', false)).toBe('none');
  });
});
