import { useRef, type RefObject } from 'react';
import { EyeOff, Undo2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger, MenuItem } from '@/components/ui/dropdown-menu';
import type { JournalTripDto } from '@/lib/types';
import { CONTENTS_STYLE } from '../config/frontMatter';
import { FOCUS } from '../config/shell';
import type { ContentsRow } from '../domain/bookSequence';
import { TRUNCATE } from './contents/parts';

interface Props {
  rows: readonly ContentsRow[];
  tripById: ReadonlyMap<string, JournalTripDto>;
  list: RefObject<HTMLOListElement | null>;
  onShow(tripId: string): void;
}

export function HiddenRowsMenu({ rows, tripById, list, onShow }: Props) {
  const { t } = useTranslation();
  const shownAgain = useRef<string | null>(null);
  return (
    <li data-testid="contents-hidden-more">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className={`flex w-full items-center gap-[9px] rounded-md border-0 bg-transparent px-2 text-left text-[var(--book-pencil)] hover:bg-[var(--book-brass-soft)] ${FOCUS}`}
            style={{ height: CONTENTS_STYLE.chapterRowH, margin: `0 -${CONTENTS_STYLE.rowBleed}px`, width: `calc(100% + ${2 * CONTENTS_STYLE.rowBleed}px)`, fontSize: CONTENTS_STYLE.chapterDateSize + 3 }}
          >
            <EyeOff aria-hidden="true" width={CONTENTS_STYLE.chevron} height={CONTENTS_STYLE.chevron} className="shrink-0" />
            <span style={TRUNCATE}>{t('book.contents.moreHidden', { count: rows.length })}</span>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          onCloseAutoFocus={(event) => {
            // Without a target the menu close drops focus on the body.
            if (shownAgain.current === null) return;
            event.preventDefault();
            const id = shownAgain.current;
            shownAgain.current = null;
            const row = list.current?.querySelector<HTMLElement>(`[data-trip-id="${id}"] button`);
            (row ?? list.current)?.focus();
          }}
        >
          {rows.map((row) => (
            <MenuItem
              key={row.tripId}
              onSelect={() => {
                shownAgain.current = row.tripId;
                onShow(row.tripId);
              }}
            >
              <Undo2 aria-hidden="true" width={15} height={15} className="shrink-0 text-[var(--ink-muted)]" />
              <span className="min-w-0 truncate">{row.titleOverride?.trim() || tripById.get(row.tripId)?.title}</span>
              <small className="ml-auto shrink-0 pl-3.5 text-[11.5px] text-[var(--ink-muted)]">{t('book.contents.showAgain')}</small>
            </MenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}
