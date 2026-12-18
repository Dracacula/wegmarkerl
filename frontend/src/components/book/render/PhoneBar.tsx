import { useState, type ReactNode } from 'react';
import { BookOpen, List } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Dialog } from '@/components/ui';
import type { TabItem } from '../domain/bookNavigation';

interface Props {
  tabs: readonly TabItem[];
  onContents(): void;
  onSelectTab(item: TabItem): void;
  /** The brass "Add to today" button (renders nothing when no chapter can take a quick add). */
  quickAdd: ReactNode;
}

const FOCUS = 'outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]';
const TOOL = `flex w-[68px] flex-col items-center gap-[3px] border-0 bg-transparent p-0 text-[11px] font-semibold text-[var(--book-ink-2)] ${FOCUS}`;

/** Phone bottom bar (sheet f): Contents, Chapters and the quick add. */
export function PhoneBar({ tabs, onContents, onSelectTab, quickAdd }: Props) {
  const { t } = useTranslation();
  const [chapters, setChapters] = useState(false);

  return (
    <>
      <nav
        data-testid="phone-bar"
        aria-label={t('book.nav.tools')}
        className="flex shrink-0 items-center gap-1.5 px-3.5 py-2"
        style={{ background: 'var(--book-tray)', boxShadow: '0 -1px 0 var(--book-desk-line)' }}
      >
        <button type="button" data-testid="phone-bar-contents" onClick={onContents} className={TOOL}>
          <List aria-hidden="true" width={20} height={20} />
          {t('book.tabs.contents')}
        </button>
        <button type="button" data-testid="phone-bar-chapters" onClick={() => setChapters(true)} className={TOOL}>
          <BookOpen aria-hidden="true" width={20} height={20} />
          {t('book.nav.chapters')}
        </button>
        <span className="ml-auto flex min-w-0 items-center">{quickAdd}</span>
      </nav>
      <Dialog open={chapters} onOpenChange={setChapters} title={t('book.nav.chapters')} size="sm">
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {tabs.map((item) => (
            <li key={item.key}>
              <button
                type="button"
                data-testid="phone-chapter"
                aria-current={item.active ? 'true' : undefined}
                onClick={() => {
                  setChapters(false);
                  onSelectTab(item);
                }}
                className="flex w-full min-w-0 items-center rounded-md border-0 bg-transparent px-3 py-2.5 text-left text-sm hover:bg-[var(--book-brass-soft)]"
                style={{ fontWeight: item.active ? 600 : 500, background: item.active ? 'var(--book-brass-soft)' : undefined }}
              >
                <span className="min-w-0 flex-1 break-words">{item.kind === 'contents' ? t('book.tabs.contents') : item.label}</span>
              </button>
            </li>
          ))}
        </ul>
      </Dialog>
    </>
  );
}
