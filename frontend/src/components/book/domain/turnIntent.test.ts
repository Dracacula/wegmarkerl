import { describe, expect, it } from 'vitest';
import { edgeTapDirection, turnIntent, type EdgeTapInput, type TurnIntentInput } from './turnIntent';

const press = (extra: Partial<TurnIntentInput>): TurnIntentInput => ({
  mode: 'design',
  hasSelection: false,
  isEditingText: false,
  onText: false,
  pressTarget: 'empty-paper',
  pointerType: 'mouse',
  ...extra,
});

describe('turnIntent', () => {
  it('design mode: a finger may swipe from an item, a marker or an idle text field while nothing is selected', () => {
    for (const pressTarget of ['element', 'marker', 'idle-text'] as const) {
      expect(turnIntent(press({ pressTarget, pointerType: 'touch' }))).toBe('turn');
      expect(turnIntent(press({ pressTarget, pointerType: 'touch', hasSelection: true }))).toBe('none');
      expect(turnIntent(press({ pressTarget, pointerType: 'mouse' }))).toBe('none');
      expect(turnIntent(press({ pressTarget, pointerType: 'pen' }))).toBe('none');
    }
  });

  it.each([
    ['editing text blocks even the curl', { isEditingText: true, pressTarget: 'turn-curl' }, 'none'],
    ['editing text blocks a finger on paper', { isEditingText: true, pointerType: 'touch', mode: 'read' }, 'none'],
    ['a control never turns', { pressTarget: 'control', pointerType: 'touch', mode: 'read' }, 'none'],
    ['the curl turns despite a selection', { pressTarget: 'turn-curl', hasSelection: true }, 'turn'],
    ['empty paper with a selection only deselects', { hasSelection: true }, 'deselect'],
    ['a finger on empty paper with a selection only deselects', { hasSelection: true, pointerType: 'touch' }, 'deselect'],
    ['reading ignores a selection', { mode: 'read', hasSelection: true }, 'turn'],
    ['designing turns from paper even over text', { onText: true }, 'turn'],
    ['reading: a mouse on text selects it', { mode: 'read', onText: true }, 'none'],
    ['reading: a pen on text selects it', { mode: 'read', onText: true, pointerType: 'pen' }, 'none'],
    ['reading: a finger on text turns', { mode: 'read', onText: true, pointerType: 'touch' }, 'turn'],
    ['reading: an element is like paper', { mode: 'read', pressTarget: 'element' }, 'turn'],
    ['reading: text of an element is selectable', { mode: 'read', pressTarget: 'element', onText: true }, 'none'],
    ['reading: a mouse on a marker does not turn', { mode: 'read', pressTarget: 'marker' }, 'none'],
    ['reading: a mouse on an idle text field does not turn', { mode: 'read', pressTarget: 'idle-text' }, 'none'],
  ] as const)('%s', (_name, input, intent) => {
    expect(turnIntent(press(input))).toBe(intent);
  });
});

const tap = (extra: Partial<EdgeTapInput>): EdgeTapInput => ({
  intent: 'turn',
  pointerType: 'touch',
  x: 200,
  box: { left: 0, right: 400 },
  outerLeft: true,
  outerRight: true,
  px: 40,
  ...extra,
});

describe('edgeTapDirection', () => {
  it('turns within the strip of the outer edge on each side', () => {
    expect(edgeTapDirection(tap({ x: 39 }))).toBe('prev');
    expect(edgeTapDirection(tap({ x: 361 }))).toBe('next');
  });
  it('does nothing outside the strip', () => {
    expect(edgeTapDirection(tap({ x: 40 }))).toBeNull();
    expect(edgeTapDirection(tap({ x: 200 }))).toBeNull();
    expect(edgeTapDirection(tap({ x: 360 }))).toBeNull();
  });
  it('is for touch only', () => {
    expect(edgeTapDirection(tap({ x: 5, pointerType: 'mouse' }))).toBeNull();
    expect(edgeTapDirection(tap({ x: 5, pointerType: 'pen' }))).toBeNull();
  });
  it('needs the press to be a turn intent', () => {
    expect(edgeTapDirection(tap({ x: 5, intent: 'deselect' }))).toBeNull();
    expect(edgeTapDirection(tap({ x: 5, intent: 'none' }))).toBeNull();
  });
  it('ignores the gutter side of a page', () => {
    expect(edgeTapDirection(tap({ x: 5, outerLeft: false }))).toBeNull();
    expect(edgeTapDirection(tap({ x: 395, outerRight: false }))).toBeNull();
    expect(edgeTapDirection(tap({ x: 395, outerLeft: false }))).toBe('next');
  });
});
