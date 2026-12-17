import { createContext, useContext } from 'react';
import type { JournalElement } from '../domain/chapterDocument';

export type StageMode = 'read' | 'design' | 'share';

export type ElementPatcher = (fn: (cur: JournalElement) => JournalElement) => void;

export interface PageRenderContextValue {
  /** The page's own day is still ahead; elements without a day of their own follow it. */
  upcoming: boolean;
}

export const PageRenderContext = createContext<PageRenderContextValue>({ upcoming: false });

export function usePageRender(): PageRenderContextValue {
  return useContext(PageRenderContext);
}
