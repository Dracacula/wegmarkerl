import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { useMediaQuery } from '@/lib/useMediaQuery';
import type { SharedJournalDto } from '@/lib/types';
import { SPREAD_MEDIA_QUERY } from './config/shell';
import { sharedMarkers } from './domain/bookMarkers';
import { shareBookDocument } from './domain/shareCover';
import type { BookMode } from './domain/stageScale';
import type { BookAppChrome } from './render/BookAppChrome';
import { PhoneViewerHeader } from './render/PhoneHeader';
import { SettingsTrigger } from './render/SettingsTrigger';
import { useBookFoil } from './render/useBookFoil';
import { sharedTripOf } from './render/sharedTrip';
import { SharedTitleBar } from './render/SharedTitleBar';
import { SingleChapterBook } from './render/SingleChapterBook';

export interface SharedJournalBookProps {
  journal: SharedJournalDto;
  shareToken: string;
  appHeader?: ReactNode;
  app?: BookAppChrome;
}

export function SharedJournalBook({ journal, shareToken, appHeader, app }: SharedJournalBookProps) {
  const mode: BookMode = useMediaQuery(SPREAD_MEDIA_QUERY, true) ? 'spread' : 'single';
  const trip = useMemo(() => sharedTripOf(journal), [journal]);
  const book = useMemo(() => shareBookDocument(journal.cover, journal.title), [journal.cover, journal.title]);
  useBookFoil(book.cover);
  const markers = useMemo(() => sharedMarkers(journal.markers, journal.tripId), [journal.markers, journal.tripId]);
  const phoneBar = mode === 'single' && app !== undefined;

  return (
    <>
      {!phoneBar && appHeader}
      <SingleChapterBook
        trip={trip}
        documentJson={journal.documentJson}
        today={journal.today}
        book={book}
        markers={markers}
        mode={mode}
        shareToken={shareToken}
        beginsOn={journal.beginsOn}
        title={journal.title}
        header={(counter) =>
          phoneBar ? (
            <PhoneViewerHeader logo={app.logo} counter={counter} settings={app.settings(<SettingsTrigger />)} />
          ) : (
            <SharedTitleBar title={journal.title} counter={mode === 'single' && counter} />
          )
        }
      />
    </>
  );
}
