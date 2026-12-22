import { useCallback, useState } from 'react';
import { api } from '@/lib/api';
import { COVER_TABS, type CoverTab } from '../config/frontMatter';
import type { JournalBookCover } from '../domain/bookDocument';
import { CoverToolbox, type CoverTabRequest } from './CoverToolbox';
import type { TrayVariant } from './TrayFrame';
import type { BookEdits } from '../state/editingApi';

interface Options {
  /** Designing, with the closed cover on screen: the toolbox takes the tray's place. */
  active: boolean;
  cover: JournalBookCover;
  displayName: string;
  edits: BookEdits;
  variant: TrayVariant;
}

/** The cover's toolbox and the way to ask it for a tab, as pressing the label or the photo window does. */
export function useCoverToolbox({ active, cover, displayName, edits, variant }: Options) {
  const [request, setRequest] = useState<CoverTabRequest>({ tab: COVER_TABS[0], seq: 0 });
  const requestTab = useCallback((tab: CoverTab) => setRequest((current) => ({ tab, seq: current.seq + 1 })), []);
  const node = active ? (
    <CoverToolbox
      cover={cover}
      displayName={displayName}
      photoUrl={cover.photoAttachmentId ? api.attachments.url(cover.photoAttachmentId, undefined, 'thumb') : undefined}
      edits={edits}
      variant={variant}
      request={request}
    />
  ) : null;
  return { node, requestTab };
}
