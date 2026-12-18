import { Crosshair, Map as MapIcon, Pencil, PencilLine, Trash2, WandSparkles, type LucideIcon } from 'lucide-react';
import type { FillMode } from '../domain/chapterTypes';

export interface FillModeOption {
  id: FillMode;
  icon: LucideIcon;
  /** The tiny page of sheet d: the catalog layout it draws, and whether the slots are only outlined (Assist leaves the arranging to the reader). */
  diagram: { layoutId: string; outlined: boolean };
}

export const FILL_MODE_OPTIONS: readonly FillModeOption[] = [
  { id: 'autopilot', icon: WandSparkles, diagram: { layoutId: 'photo-grid.v1', outlined: false } },
  { id: 'assist', icon: Crosshair, diagram: { layoutId: 'photo-note.v1', outlined: true } },
  { id: 'manual', icon: PencilLine, diagram: { layoutId: 'blank.v1', outlined: false } },
];

/** Rules that hold in every mode, in sheet d's order. */
export const FILL_RULES: readonly { id: 'arranged' | 'deleted' | 'live'; icon: LucideIcon }[] = [
  { id: 'arranged', icon: Pencil },
  { id: 'deleted', icon: Trash2 },
  { id: 'live', icon: MapIcon },
];

export const FILL_CARD = { widthClass: 'sm:max-w-[880px]', diagram: { w: 50, h: 68 } } as const;
