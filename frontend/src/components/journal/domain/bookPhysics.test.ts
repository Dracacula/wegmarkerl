import { describe, expect, it } from 'vitest';
import { computeHardcoverStageVisibility } from './bookPhysics';

describe('computeHardcoverStageVisibility', () => {
  it('shows only the right half silhouette when the book is closed at rest', () => {
    const vis = computeHardcoverStageVisibility({
      hasCover: true,
      isCoverClosed: true,
      activeTurnKind: null,
      turnProgress: 0,
      isSinglePage: false,
    });

    expect(vis.showClosedCoverOnly).toBe(true);
    expect(vis.showLeftBackingBoard).toBe(false);
    expect(vis.showRightBackingBoard).toBe(true);
    expect(vis.showLeftDeck).toBe(false);
    expect(vis.showRightDeck).toBe(true);
    expect(vis.showCenterSpine).toBe(false);
    expect(vis.leftBoardOpacity).toBe(0);
  });

  it('keeps the left hardcover board hidden immediately after grabbing the closed hardcover handle', () => {
    const justGrabbed = computeHardcoverStageVisibility({
      hasCover: true,
      isCoverClosed: true,
      activeTurnKind: 'open-cover',
      turnProgress: 0.03,
      isSinglePage: false,
    });

    expect(justGrabbed.showClosedCoverOnly).toBe(false);
    expect(justGrabbed.showLeftBackingBoard).toBe(false);
    expect(justGrabbed.showLeftDeck).toBe(false);
    expect(justGrabbed.showCenterSpine).toBe(false);
    expect(justGrabbed.leftBoardOpacity).toBe(0);
    expect(justGrabbed.showRightBackingBoard).toBe(true);

    const beforeMidpoint = computeHardcoverStageVisibility({
      hasCover: true,
      isCoverClosed: true,
      activeTurnKind: 'open-cover',
      turnProgress: 0.45,
      isSinglePage: false,
    });

    expect(beforeMidpoint.showLeftBackingBoard).toBe(false);
    expect(beforeMidpoint.leftBoardOpacity).toBe(0);
  });

  it('reveals the left backing board smoothly only after the opening cover crosses midpoint', () => {
    const afterMidpoint = computeHardcoverStageVisibility({
      hasCover: true,
      isCoverClosed: true,
      activeTurnKind: 'open-cover',
      turnProgress: 0.65,
      isSinglePage: false,
    });

    expect(afterMidpoint.showLeftBackingBoard).toBe(true);
    expect(afterMidpoint.leftBoardOpacity).toBeGreaterThan(0);
    expect(afterMidpoint.leftBoardOpacity).toBeLessThanOrEqual(1);
    expect(afterMidpoint.showCenterSpine).toBe(true);

    const nearlyOpen = computeHardcoverStageVisibility({
      hasCover: true,
      isCoverClosed: true,
      activeTurnKind: 'open-cover',
      turnProgress: 0.98,
      isSinglePage: false,
    });

    expect(nearlyOpen.showLeftBackingBoard).toBe(true);
    expect(nearlyOpen.leftBoardOpacity).toBeCloseTo(1, 2);
    expect(nearlyOpen.showLeftDeck).toBe(true);
  });

  it('keeps the left backing board hidden once a closing cover folds past midpoint', () => {
    const justStartedClosing = computeHardcoverStageVisibility({
      hasCover: true,
      isCoverClosed: false,
      activeTurnKind: 'close-cover',
      turnProgress: 0.05,
      isSinglePage: false,
    });

    expect(justStartedClosing.showLeftBackingBoard).toBe(true);
    expect(justStartedClosing.leftBoardOpacity).toBeGreaterThan(0.5);

    const pastMidpointClosing = computeHardcoverStageVisibility({
      hasCover: true,
      isCoverClosed: false,
      activeTurnKind: 'close-cover',
      turnProgress: 0.55,
      isSinglePage: false,
    });

    expect(pastMidpointClosing.showLeftBackingBoard).toBe(false);
    expect(pastMidpointClosing.showLeftDeck).toBe(false);
    expect(pastMidpointClosing.showCenterSpine).toBe(false);
    expect(pastMidpointClosing.leftBoardOpacity).toBe(0);
  });

  it('shows full open spread boards when open at rest or turning inner pages', () => {
    const openSpread = computeHardcoverStageVisibility({
      hasCover: true,
      isCoverClosed: false,
      activeTurnKind: null,
      turnProgress: 0,
      isSinglePage: false,
    });

    expect(openSpread.showClosedCoverOnly).toBe(false);
    expect(openSpread.showLeftBackingBoard).toBe(true);
    expect(openSpread.showRightBackingBoard).toBe(true);
    expect(openSpread.showLeftDeck).toBe(true);
    expect(openSpread.showRightDeck).toBe(true);
    expect(openSpread.showCenterSpine).toBe(true);
    expect(openSpread.leftBoardOpacity).toBe(1);
  });
});
