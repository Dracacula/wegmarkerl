import { describe, expect, it } from 'vitest';
import { labelsCollide, placeLabel, truncateLabel } from './labelPlacement';

const SIZE = { width: 400, height: 280 };

describe('placeLabel', () => {
  it('writes to the right of the stop', () => {
    expect(placeLabel({ x: 100, y: 100 }, 50, SIZE)).toMatchObject({ align: 'left', x: 107, y: 99, left: 107, right: 157 });
  });

  it('flips to the left when the text would leave the plate', () => {
    expect(placeLabel({ x: 380, y: 100 }, 50, SIZE)).toMatchObject({ align: 'right', x: 373, left: 323, right: 373 });
  });

  it('keeps the text off the top and bottom edge', () => {
    expect(placeLabel({ x: 100, y: 0 }, 50, SIZE).y).toBe(10);
    expect(placeLabel({ x: 100, y: 280 }, 50, SIZE).y).toBe(270);
  });
});

describe('labelsCollide', () => {
  const at = (x: number, y: number) => placeLabel({ x, y }, 50, SIZE);

  it('for stops on top of each other and for texts on one line that touch', () => {
    expect(labelsCollide(at(100, 100), at(105, 105))).toBe(true);
    expect(labelsCollide(at(100, 100), at(150, 105))).toBe(true);
  });

  it('not for texts side by side or on separate lines', () => {
    expect(labelsCollide(at(100, 100), at(160, 100))).toBe(false);
    expect(labelsCollide(at(100, 100), at(120, 120))).toBe(false);
  });
});

describe('truncateLabel', () => {
  it('trims, keeps a text at the limit and shortens a longer one', () => {
    expect(truncateLabel(' Wien ', 4)).toBe('Wien');
    expect(truncateLabel('Bad Ischl', 5)).toBe('Bad...');
  });
});
