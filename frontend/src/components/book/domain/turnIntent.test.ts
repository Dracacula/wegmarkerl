import { describe, expect, it } from 'vitest';
import { edgeTapDirection, turnIntent, type EdgeTapInput, type PressTarget, type TurnIntentInput } from './turnIntent';

const modes = ['read', 'design'] as const;
const targets: PressTarget[] = ['empty-paper', 'element', 'turn-curl', 'control', 'marker', 'idle-text'];

const pointers = ['mouse', 'pen', 'touch'] as const;

const expected = ({ mode, hasSelection, isEditingText, pressTarget, pointerType, onText }: TurnIntentInput) => {
  if (isEditingText) return 'none';
  if (pressTarget === 'control') return 'none';
  if (pressTarget === 'turn-curl') return 'turn';
  if (pressTarget === 'marker' || pressTarget === 'idle-text' || (pressTarget === 'element' && mode === 'design')) return pointerType === 'touch' && !hasSelection ? 'turn' : 'none';
  if (pressTarget === 'empty-paper' && mode === 'design' && hasSelection) return 'deselect';
  return mode === 'read' && pointerType !== 'touch' && onText ? 'none' : 'turn';
};

describe('turnIntent', () => {
  it('design mode: a finger may swipe from an item, a marker or an idle text field while nothing is selected', () => {
    for (const pressTarget of ['element', 'marker', 'idle-text'] as const) {
      const press = { mode: 'design', isEditingText: false, onText: false, pressTarget } as const;
      expect(turnIntent({ ...press, hasSelection: false, pointerType: 'touch' })).toBe('turn');
      expect(turnIntent({ ...press, hasSelection: true, pointerType: 'touch' })).toBe('none');
      expect(turnIntent({ ...press, hasSelection: false, pointerType: 'mouse' })).toBe('none');
    }
  });

  for (const mode of modes)
    for (const hasSelection of [false, true])
      for (const isEditingText of [false, true])
        for (const pressTarget of targets)
          for (const pointerType of pointers)
            for (const onText of [false, true]) {
              const input = { mode, hasSelection, isEditingText, pressTarget, pointerType, onText };
              it(`${mode} selection=${hasSelection} editing=${isEditingText} text=${onText} ${pointerType} on ${pressTarget} → ${expected(input)}`, () => {
                expect(turnIntent(input)).toBe(expected(input));
              });
            }

  it('a selection plus empty paper only deselects', () => {
    expect(turnIntent({ mode: 'design', hasSelection: true, isEditingText: false, onText: false, pressTarget: 'empty-paper', pointerType: 'mouse' })).toBe('deselect');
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
