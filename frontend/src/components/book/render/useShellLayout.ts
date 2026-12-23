import { BOOK_CHROME, BOOK_FRAME, LANDSCAPE_PHONE, PAGE_FLAG, SLIPS } from '../config/shell';
import { PAGE_H, PAGE_W } from '../config/stage';
import { computeBookScale, type BookMode } from '../domain/stageScale';
import { useBoxHeight } from './useBoxHeight';
import { useDeskViewport } from './useDeskViewport';
import { useTrayRoom } from './useTrayRoom';

interface ShellLayoutInput {
  mode: BookMode;
  landscapePhone: boolean;
  design: boolean;
  leaves: number;
  footSpace: number;
  hasHeader: boolean;
  hasBanner: boolean;
  hasTrayBelow: boolean;
  hasSlipAbove: boolean;
}

export function useShellLayout({ mode, landscapePhone, design, leaves, footSpace, hasHeader, hasBanner, hasTrayBelow, hasSlipAbove }: ShellLayoutInput) {
  const desk = useDeskViewport();
  const header = useBoxHeight(hasHeader);
  const banner = useBoxHeight(hasBanner);
  const tray = useBoxHeight(hasTrayBelow);
  const { room: trayRoom, onPress } = useTrayRoom(tray.height);

  const bandSpace = (design ? PAGE_FLAG.designTopSpace : 0) + (hasSlipAbove ? SLIPS.singleSpace : 0);
  const chrome = landscapePhone ? LANDSCAPE_PHONE.chrome[design ? 'design' : 'read'] : BOOK_CHROME[mode];
  const scale = computeBookScale(desk.viewport, mode, {
    ...chrome,
    frameH: 2 * BOOK_FRAME.margin,
    top: chrome.top + bandSpace + header.height + banner.height,
    bottom: chrome.bottom + footSpace + trayRoom,
  });

  return {
    deskRef: desk.ref,
    headerRef: header.ref,
    bannerRef: banner.ref,
    trayRef: tray.ref,
    trayHeight: tray.height,
    trayRoom,
    onPress,
    bandSpace,
    scale,
    frameW: leaves * PAGE_W + 2 * BOOK_FRAME.margin,
    frameH: PAGE_H + 2 * BOOK_FRAME.margin,
  };
}
