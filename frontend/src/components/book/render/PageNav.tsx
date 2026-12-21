import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { StripItem } from '../domain/bookNavigation';
import type { PageTools } from '../edit/PageFlagMenu';
import { ChapterSheet } from './ChapterSurface';
import { PageCounter } from './PageCounter';
import { PageSheet, type BookRows } from './PageSheet';

interface Props {
  items: readonly StripItem[];
  currentKey: string | undefined;
  onJump(index: number): void;
  title: string;
  subtitle?: string;
  /** Contents and chapters; absent in the shared viewer. */
  book?: BookRows;
  /** Page editing; present while designing a page the user may edit. */
  tools?: PageTools | null;
  /** Counts up each time something outside (the phone's flag strip) asks for the chapter list. */
  chapterListRequest?: number;
}

/** The phone's page counter and the bottom sheet it opens. */
export function PageNav({ items, currentKey, onJump, title, subtitle, book, tools, chapterListRequest = 0 }: Props) {
  const { t } = useTranslation();
  const counter = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [chapters, setChapters] = useState(false);
  const [seenRequest, setSeenRequest] = useState(chapterListRequest);
  if (seenRequest !== chapterListRequest) {
    setSeenRequest(chapterListRequest);
    if (chapterListRequest > 0 && book) {
      setOpen(true);
      setChapters(true);
    }
  }
  const position = items.findIndex((item) => item.key === currentKey);

  const close = () => {
    setOpen(false);
    setChapters(false);
  };
  const shown = useRef(currentKey);
  useEffect(() => {
    if (shown.current === currentKey) return;
    shown.current = currentKey;
    close();
  }, [currentKey]);

  return (
    <>
      <PageCounter
        ref={counter}
        position={position >= 0 ? { current: position + 1, total: items.length } : null}
        open={open}
        onOpen={() => setOpen(true)}
      />
      <ChapterSheet
        open={open}
        onOpenChange={(next) => (next ? setOpen(true) : close())}
        title={chapters ? t('book.nav.chapters') : title}
        subtitle={chapters ? undefined : subtitle}
        testId="page-sheet"
        className="max-h-[80dvh]"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          counter.current?.focus();
        }}
      >
        <PageSheet items={items} currentKey={currentKey} onJump={onJump} onClose={close} tools={tools} book={book} chaptersOpen={chapters} onChaptersOpen={setChapters} />
      </ChapterSheet>
    </>
  );
}
