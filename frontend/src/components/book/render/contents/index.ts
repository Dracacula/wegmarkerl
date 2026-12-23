import { CONTENTS_ALL_DAYS_PER_CHAPTER, INDEX_STYLE } from '../../config/contentsDesigns';
import { CONTENTS_STYLE } from '../../config/frontMatter';
import { foldOutDays, type DayFoldOut } from '../../domain/contentsFit';
import { IndexDesign } from './IndexDesign';
import { LedgerDesign } from './LedgerDesign';
import { RouteDesign } from './RouteDesign';
import type { ContentsDesign, FoldInput } from './types';

function foldAsRows({ counts, mode, pageIndex, chapterRows, hasDedication, reserved }: FoldInput): DayFoldOut[] {
  return foldOutDays({ pageIndex, chapterRows, hasDedication, reserved, days: counts, perChapter: mode === 'all' ? CONTENTS_ALL_DAYS_PER_CHAPTER : undefined });
}

function foldAsRange({ counts }: FoldInput): DayFoldOut[] {
  return counts.map((count) => ({ shown: Math.min(count, INDEX_STYLE.rangeDays), more: Math.max(0, count - INDEX_STYLE.rangeDays) }));
}

export const CONTENTS_DESIGNS: Readonly<Record<string, ContentsDesign>> = {
  ledger: { Render: LedgerDesign, fold: foldAsRows },
  route: { Render: RouteDesign, fold: foldAsRows },
  index: { Render: IndexDesign, fold: foldAsRange, bleedRight: CONTENTS_STYLE.right },
};

export const contentsDesignOf = (id: string): ContentsDesign => CONTENTS_DESIGNS[id] ?? CONTENTS_DESIGNS.ledger;
