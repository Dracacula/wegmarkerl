import { RIBBON } from '../config/shell';
import type { BookMode } from './stageScale';

export type TrayDock = 'bottom' | 'side';

export interface BookLayout {
  mode: BookMode;
  trayDock: TrayDock;
}

/** Wide screens and sideways phones read as a spread; only a sideways phone docks the toolbox to the side. */
export function bookLayout({ wide, landscapePhone }: { wide: boolean; landscapePhone: boolean }): BookLayout {
  return { mode: wide || landscapePhone ? 'spread' : 'single', trayDock: landscapePhone ? 'side' : 'bottom' };
}

/** Room a phone keeps under the book, so what sticks out at the bottom is on the screen and can be pressed. A desk has it anyway. */
export function footSpace({ mode, landscapePhone, markers }: { mode: BookMode; landscapePhone: boolean; markers: number }): number {
  if (markers === 0) return 0;
  if (mode === 'single') return RIBBON.foot;
  return landscapePhone ? RIBBON.footSideways : 0;
}
