import type { ReactNode } from 'react';
import type { JournalTripDto } from '@/lib/types';
import type { JournalBookContents, JournalBookCover, JournalBookRibbon } from '../domain/bookDocument';
import type { JournalMarker } from '../domain/bookMarkers';
import type { FillMode, JournalPageDocV2 } from '../domain/chapterTypes';

export interface BookEdits {
  cover: {
    setTitle(text: string): void;
    setNameLine(text: string): void;
    set(patch: Partial<JournalBookCover>): void;
    pickPhoto(): void;
    fitPhoto(): void;
  };
  bookplate: {
    setName(text: string): void;
    setNote(text: string): void;
    setDesign(design: string): void;
    follow(): void;
  };
  contents: {
    setHeading(text: string): void;
    setDedication(text: string): void;
    renameChapter(tripId: string, text: string): void;
    setHidden(tripId: string, hidden: boolean): void;
    setLook(patch: { design?: string; days?: JournalBookContents['days'] }): void;
    setChapterTab(tripId: string, patch: { colour?: string; divider?: string }): void;
  };
  markers: {
    patch(id: string, patch: Partial<JournalMarker>): void;
    commit(label: string): void;
    remove(id: string): void;
    add(marker: JournalMarker): void;
    set(id: string, patch: Partial<JournalMarker>): void;
    setText(id: string, text: string): void;
    setTitle(id: string, title: string): void;
    raise(id: string): void;
  };
  ribbon: {
    set(patch: JournalBookRibbon): void;
    nudge(x: number): void;
  };
  settle(): void;
  begin(): void;
  cancel(): boolean;
  field: { onBegin(): void; onCancel(): boolean; onCommit(): void };
}

export interface PageCan {
  arrangeAgain: boolean;
  duplicate: boolean;
  moveEarlier: boolean;
  moveLater: boolean;
}

export interface PageFlagData {
  page: JournalPageDocV2;
  number: number | null;
  trip: JournalTripDto;
  fillMode: FillMode;
  can: PageCan;
}

export interface PageActions {
  changeLayout(pageId: string): void;
  arrangeAgain(pageId: string): void;
  duplicate(pageId: string): void;
  move(pageId: string, direction: -1 | 1): void;
  remove(pageId: string): void;
  fillMode(): void;
}

export interface PageTools {
  flag: PageFlagData;
  actions: PageActions;
  add: ReactNode;
}
