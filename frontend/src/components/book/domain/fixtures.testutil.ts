import type { JournalDocumentV2, JournalElement, JournalPageDocV2 } from './chapterTypes';

export const note = (id: string, extra: Partial<JournalElement> = {}): JournalElement =>
  ({
    id,
    type: 'note',
    x: 10,
    y: 20,
    w: 40,
    h: 20,
    rotation: 0,
    zIndex: 1,
    fontScale: 1,
    text: '  keep\r\n  me  ',
    ...extra,
  }) as JournalElement;

export const photo = (id: string, extra: Partial<JournalElement> = {}): JournalElement =>
  ({ id, type: 'photo', attachmentId: 'a1', x: 10, y: 14, w: 80, h: 46, rotation: 0, zIndex: 1, ...extra }) as JournalElement;

export const page = (id: string, elements: JournalElement[], extra: Partial<JournalPageDocV2> = {}): JournalPageDocV2 => ({
  id,
  kind: 'custom',
  arrangedBy: 'auto',
  elements,
  ...extra,
});

export const doc = (...pages: JournalPageDocV2[]): JournalDocumentV2 => ({
  version: 2,
  fillMode: 'autopilot',
  generatedDayKeys: [],
  removedDayKeys: [],
  pages,
});
