import { describe, expect, it } from 'vitest';
import { pickNextWaiting, pinsInState } from './atlasViewRules';

describe('pickNextWaiting', () => {
  it('walks the list round and skips the country in view', () => {
    expect(pickNextWaiting([], 0, null)).toBeNull();
    expect(pickNextWaiting(['AT', 'IT'], 0, null)).toEqual({ code: 'AT', cursor: 1 });
    expect(pickNextWaiting(['AT', 'IT'], 0, 'AT')).toEqual({ code: 'IT', cursor: 0 });
    expect(pickNextWaiting(['AT'], 3, 'AT')).toEqual({ code: 'AT', cursor: 0 });
  });
});

describe('pinsInState', () => {
  it('drops pins whose country is unknown or in another state', () => {
    const countries = new Map([['AT', { state: 'Scratched' }]]);
    expect(pinsInState([{ code: 'AT' }, { code: 'IT' }], countries, 'Scratched')).toEqual([{ code: 'AT' }]);
    expect(pinsInState([{ code: 'AT' }], countries, 'UnderFoil')).toEqual([]);
  });
});
