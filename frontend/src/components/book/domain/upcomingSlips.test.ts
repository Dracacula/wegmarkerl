import { describe, expect, it } from 'vitest';
import { upcomingSlips } from './upcomingSlips';

const X = { tripId: 'x', title: 'Trip X', days: 12 };
const Y = { tripId: 'y', title: 'Trip Y', days: 30 };

describe('upcomingSlips', () => {
  it('shows the start on the left page and the share note on the right page of one upcoming chapter', () => {
    expect(upcomingSlips({ left: X, right: X })).toEqual({
      left: [{ kind: 'starts', title: 'Trip X', days: 12 }],
      right: [{ kind: 'share', title: 'Trip X', days: 12 }],
    });
  });

  it('gives each page the start of its own chapter when two upcoming chapters meet at the spine', () => {
    expect(upcomingSlips({ left: X, right: Y })).toEqual({
      left: [{ kind: 'starts', title: 'Trip X', days: 12 }],
      right: [{ kind: 'starts', title: 'Trip Y', days: 30 }],
    });
  });

  it('never puts the start of a chapter on the page of the chapter before it', () => {
    expect(upcomingSlips({ left: undefined, right: Y })).toEqual({
      right: [
        { kind: 'starts', title: 'Trip Y', days: 30 },
        { kind: 'share', title: 'Trip Y', days: 30 },
      ],
    });
  });

  it('keeps both notes on a lone upcoming page, on whichever side it is', () => {
    expect(upcomingSlips({ left: X, right: undefined }).left?.map((slip) => slip.kind)).toEqual(['starts', 'share']);
    expect(upcomingSlips({ left: X, right: undefined }).right).toBeUndefined();
  });

  it('says nothing about links where none exist, and moves nothing else', () => {
    expect(upcomingSlips({ left: X, right: X }, false)).toEqual({ left: [{ kind: 'starts', title: 'Trip X', days: 12 }], right: [] });
    expect(upcomingSlips({ right: Y }, false)).toEqual({ right: [{ kind: 'starts', title: 'Trip Y', days: 30 }] });
  });

  it('shows nothing when no page belongs to an upcoming chapter', () => {
    expect(upcomingSlips({})).toEqual({});
  });
});
