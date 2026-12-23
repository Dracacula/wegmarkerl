import { useEffect, useRef, useState } from 'react';
import type { TrayGroupId } from '../config/tray';
import type { JournalDocumentV2, JournalPageDocV2 } from '../domain/chapterTypes';
import type { TrayPageTab } from './Tray';

export const ELEMENT_TAB = 'element';
type TabId = TrayGroupId | typeof ELEMENT_TAB | string;

interface Options<G extends { id: TrayGroupId }> {
  groups: readonly G[];
  page: JournalPageDocV2;
  chapter: JournalDocumentV2;
  elementTabId: string | null;
  elementRequest: number;
  layoutsRequest: number;
  pageTabs: readonly TrayPageTab[];
}

/** Which of the page's own tabs is open: it follows the shown page, a changed set of tabs and a new marker selection. */
function useOpenPageTab(pageId: string, pageTabs: readonly TrayPageTab[], eagerTabs: readonly TrayPageTab[], leadTab: TrayPageTab | undefined, onLead: () => void) {
  const preferredPageTab = (eagerTabs.find((p) => p.pageId === pageId) ?? eagerTabs[eagerTabs.length - 1])?.id ?? null;
  const [openPageTab, setOpenPageTab] = useState<string | null>(preferredPageTab);
  const pageTabKey = pageTabs.filter((p) => !p.lead).map((p) => p.id).join('|');
  const [seenPageTabs, setSeenPageTabs] = useState(pageTabKey);
  if (seenPageTabs !== pageTabKey) {
    setSeenPageTabs(pageTabKey);
    setOpenPageTab(preferredPageTab);
  }
  const [seenPage, setSeenPage] = useState(pageId);
  if (seenPage !== pageId) {
    setSeenPage(pageId);
    const own = eagerTabs.find((p) => p.pageId === pageId);
    if (own) setOpenPageTab(own.id);
  }
  const [seenLead, setSeenLead] = useState(leadTab?.lead?.request ?? 0);
  if (leadTab?.lead && seenLead !== leadTab.lead.request) {
    setSeenLead(leadTab.lead.request);
    onLead();
    setOpenPageTab(leadTab.id);
  }
  return [openPageTab, setOpenPageTab] as const;
}

export function useTrayTabs<G extends { id: TrayGroupId }>({ groups, page, chapter, elementTabId, elementRequest, layoutsRequest, pageTabs }: Options<G>) {
  const [pickedTab, setTab] = useState<TrayGroupId>('layouts');
  const tab = groups.some((g) => g.id === pickedTab) ? pickedTab : groups[0].id;
  const [elementFor, setElementFor] = useState<string | null>(null);
  const [seenRequest, setSeenRequest] = useState(elementRequest);
  if (seenRequest !== elementRequest) {
    setSeenRequest(elementRequest);
    setElementFor(elementTabId);
  }
  const onElement = elementTabId !== null && elementFor === elementTabId;
  const leadTab = pageTabs.find((p) => p.lead);
  const eagerTabs = pageTabs.filter((p) => !p.passive && !p.lead);
  const [openPageTab, setOpenPageTab] = useOpenPageTab(page.id, pageTabs, eagerTabs, leadTab, () => setElementFor(null));
  const pageTab = onElement ? undefined : pageTabs.find((p) => p.id === openPageTab);
  useEffect(() => {
    if (layoutsRequest === 0) return;
    setTab('layouts');
    setElementFor(null);
    setOpenPageTab(null);
  }, [layoutsRequest]);
  const layoutless = chapter.fillMode === 'manual' && page.kind === 'day' && !page.layoutId;
  const lastPage = useRef(page.id);
  useEffect(() => {
    if (lastPage.current === page.id) return;
    lastPage.current = page.id;
    if (layoutless) {
      setTab('layouts');
      setElementFor(null);
      setOpenPageTab(null);
    }
  }, [page.id, layoutless]);

  const group = groups.find((g) => g.id === tab)!;

  const activeTab: TabId = onElement ? ELEMENT_TAB : pageTab ? pageTab.id : tab;
  const selectTab = (id: string) => {
    if (id === ELEMENT_TAB) {
      setElementFor(elementTabId);
    } else if (pageTabs.some((p) => p.id === id)) {
      setElementFor(null);
      setOpenPageTab(id);
    } else {
      setOpenPageTab(null);
      setTab(id as TrayGroupId);
      setElementFor(null);
    }
  };
  return { activeTab, tab, group, pageTab, onElement, leadTab, eagerTabs, selectTab };
}
