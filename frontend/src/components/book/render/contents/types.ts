import type { ComponentType, ReactNode } from 'react';
import type { DayFoldOut } from '../../domain/contentsFit';
import type { ContentsDays } from '../../domain/contentsDays';

export interface ContentsDayEntry {
  leafKey: string;
  title: string;
  /** Which day of the trip. */
  dayNumber: number | null;
  /** The page it is on. */
  pageNumber: number | null;
  isToday: boolean;
  upcoming: boolean;
}

/** One chapter as a design draws it; the page has already worked out what is listed and what fits. */
export interface ContentsEntry {
  leafKey: string;
  tripId: string;
  title: string;
  /** "June 2026". */
  date: string;
  pageNumber: number | null;
  planned: boolean;
  hidden: boolean;
  /** Its days are listed under it. */
  open: boolean;
  /** CSS colour of its tab. */
  colour: string;
  /** Days of the trip, listed or not. */
  dayTotal: number;
  /** The days that fit. */
  days: ContentsDayEntry[];
  /** Days left out, for "+N more". */
  more: number;
}

export interface ContentsDesignProps {
  entries: readonly ContentsEntry[];
  /** The chapter's list item, with its test hooks and, while designing, rename and hide. */
  item(entry: ContentsEntry, body: ReactNode): ReactNode;
  /** The chapter's title; an input while it is being renamed. */
  title(entry: ContentsEntry): ReactNode;
  /** The title is being typed: the row is not a button then. */
  editing(entry: ContentsEntry): boolean;
  /** Pressing a chapter. */
  onPress(entry: ContentsEntry): void;
  /** Goes to a page: a day, or the chapter for "+N more". */
  onJump(leafKey: string): void;
}

export interface FoldInput {
  /** Day counts of the chapters on this page, in order. */
  counts: readonly number[];
  mode: Exclude<ContentsDays, 'none'>;
  pageIndex: number;
  /** Chapter rows drawn on the page. */
  chapterRows: number;
  hasDedication: boolean;
}

export interface ContentsDesign {
  Render: ComponentType<ContentsDesignProps>;
  /** How many of each chapter's days the design lists, from the room the page has. */
  fold(input: FoldInput): DayFoldOut[];
  /** Pixels the design's rows reach past the list's right edge. */
  bleedRight?: number;
}
