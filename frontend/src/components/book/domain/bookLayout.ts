import { RIBBON } from '../config/shell';
import type { BookMode } from './stageScale';

export type TrayDock = 'bottom' | 'side';

export interface BookLayout {
  mode: BookMode;
  trayDock: TrayDock;
}

export function bookLayout({ wide, landscapePhone }: { wide: boolean; landscapePhone: boolean }): BookLayout {
  return { mode: wide || landscapePhone ? 'spread' : 'single', trayDock: landscapePhone ? 'side' : 'bottom' };
}

export function footSpace({ mode, landscapePhone, markers }: { mode: BookMode; landscapePhone: boolean; markers: number }): number {
  if (markers === 0) return 0;
  if (mode === 'single') return RIBBON.foot;
  return landscapePhone ? RIBBON.footSideways : 0;
}
