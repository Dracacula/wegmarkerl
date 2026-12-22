import { describe, expect, it } from 'vitest';
import { edgeTapDirection, turnIntent, type EdgeTapInput, type PressTarget, type TurnIntentInput } from './turnIntent';

const modes = ['read', 'design'] as const;
const targets: PressTarget[] = ['empty-paper', 'element', 'turn-curl', 'control', 'marker'];

const pointers = ['mouse', 'pen', 'touch'] as const;

const expected = ({ mode, hasSelection, isEditingText, pressTarget, pointerType, onText }: TurnIntentInput) => {
  if (isEditingText) return 'none';
  if (pressTarget === 'control' || pressTarget === 'marker') return 'none';
  if (pressTarget === 'turn-curl') return 'turn';
  if (pressTarget === 'element' && mode === 'design') return 'none';
  if (pressTarget === 'empty-paper' && mode === 'design' && hasSelection) return 'deselect';
  return mode === 'read' && pointerType !== 'touch' && onText ? 'none' : 'turn';
};

describe('turnIntent', () => {
  it('a press on a marker never turns the page, in either mode, selected or not', () => {
    for (const mode of modes)
      for (const hasSelection of [false, true])
        expect(turnIntent({ mode, hasSelection, isEditingText: false, onText: false, pressTarget: 'marker', pointerType: 'touch' })).toBe('none');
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

  it('design mode: a press on an element never turns, selected or not', () => {
    for (const hasSelection of [false, true]) expect(turnIntent({ mode: 'design', hasSelection, isEditingText: false, onText: false, pressTarget: 'element', pointerType: 'touch' })).toBe('none');
  });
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

describe('a marker press on touch', () => {
  it('is never an edge tap, because its intent is none', () => {
    const intent = turnIntent({ mode: 'design', hasSelection: false, isEditingText: false, onText: false, pressTarget: 'marker', pointerType: 'touch' });
    expect(edgeTapDirection({ intent, pointerType: 'touch', x: 10, box: { left: 0, right: 400 }, outerLeft: true, outerRight: true, px: 40 })).toBeNull();
  });
});
