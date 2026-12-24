import type { ComponentType, ReactNode } from 'react';
import type { DayFoldOut } from '../../domain/contentsFit';
import type { ContentsDays } from '../../domain/contentsDays';

export interface ContentsDayEntry {
  leafKey: string;
  title: string;
  dayNumber: number | null;
  pageNumber: number | null;
  isToday: boolean;
  upcoming: boolean;
}

export interface ContentsEntry {
  leafKey: string;
  tripId: string;
  title: string;
  date: string;
  pageNumber: number | null;
  planned: boolean;
  hidden: boolean;
  open: boolean;
  colour: string;
  dayTotal: number;
  days: ContentsDayEntry[];
  more: number;
  /** Stands where a chapter shows its date or days; set for the link to the archive. */
  detail?: string;
}

export interface ContentsDesignProps {
  entries: readonly ContentsEntry[];
  item(entry: ContentsEntry, body: ReactNode): ReactNode;
  title(entry: ContentsEntry): ReactNode;
  editing(entry: ContentsEntry): boolean;
  onPress(entry: ContentsEntry): void;
  onJump(leafKey: string): void;
}

export interface FoldInput {
  counts: readonly number[];
  mode: Exclude<ContentsDays, 'none'>;
  pageIndex: number;
  chapterRows: number;
  hasDedication: boolean;
}

export interface ContentsDesign {
  Render: ComponentType<ContentsDesignProps>;
  fold(input: FoldInput): DayFoldOut[];
  bleedRight?: number;
}
