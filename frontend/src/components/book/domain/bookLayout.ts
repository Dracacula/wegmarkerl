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
