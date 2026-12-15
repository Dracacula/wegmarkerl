import type { TripDayDto, TripDetailDto } from '@/lib/types';
import { NotesPanel as BaseNotesPanel, type NotesPanelProps } from './NotesPanel';

export type { NotesPanelProps } from './NotesPanel';

interface LegacyNotesPanelProps {
  tripTitle: string;
  generalNotes: string | null;
  activeDay?: TripDayDto;
  readOnly?: boolean;
  showHeader?: boolean;
  onSaveGeneralNotes?: (notes: string) => Promise<void>;
  onSaveDayNotes?: (dayId: string, notes: string) => Promise<void>;
}

export function NotesPanel(props: NotesPanelProps | LegacyNotesPanelProps) {
  if ('trip' in props) {
    return <BaseNotesPanel {...props} />;
  }

  const syntheticTrip: TripDetailDto = {
    id: '',
    title: props.tripTitle,
    description: null,
    startDate: null,
    endDate: null,
    coverAttachmentId: null,
    generalNotes: props.generalNotes,
    role: props.readOnly ? 'Viewer' : 'Owner',
    rowVersion: 0,
    categories: [],
    days: props.activeDay ? [props.activeDay] : [],
    attachments: [],
    members: [],
  };

  return (
    <BaseNotesPanel
      trip={syntheticTrip}
      selectedDayId={props.activeDay?.id ?? null}
      readOnly={props.readOnly}
      onSaveGeneralNotes={props.onSaveGeneralNotes}
      onSaveDayNotes={props.onSaveDayNotes}
    />
  );
}

export { NotesPanel as NotesDrawer };
