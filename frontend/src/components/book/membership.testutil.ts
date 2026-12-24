import type { JournalSharingDto, JournalWaitingCopyDto } from '@/lib/types';

export const sharingDto = (overrides: Partial<JournalSharingDto> = {}): JournalSharingDto => ({
  enabled: true,
  state: 'None',
  stateChangedAt: '2026-12-23T10:00:00Z',
  inSharedChapter: false,
  sharedWith: [],
  waitingCopy: null,
  archivedChapterCount: 0,
  oldPrivateNote: null,
  ...overrides,
});

export const waitingCopyDto = (overrides: Partial<JournalWaitingCopyDto> = {}): JournalWaitingCopyDto => ({
  chapterId: 'copy',
  reason: 'Removed',
  causedByDisplayName: 'Lena',
  createdAt: '2026-12-23T14:32:00Z',
  ...overrides,
});
