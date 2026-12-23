import { Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DESK_BUTTON, FOCUS } from '../../config/shell';
import { chromeButtonStyle } from '../chromeButtonStyle';
import { ChapterPopover } from '../ChapterSurface';
import { Initials } from './Initials';
import { TogetherBody } from './TogetherBody';
import { useTogetherHeading, type TogetherProps } from './useTogetherPanel';

interface Props extends TogetherProps {
  initials: readonly string[];
  design: boolean;
  iconOnly: boolean;
  open: boolean;
  onOpenChange(open: boolean): void;
}

export function TogetherPopover({ initials, design, iconOnly, open, onOpenChange, ...together }: Props) {
  const { t } = useTranslation();
  const heading = useTogetherHeading(together);
  const label = together.trip.sharing?.enabled ? t('book.together.labelShared', { count: initials.length }) : t('book.together.labelNotShared');
  return (
    <ChapterPopover
      open={open}
      onOpenChange={onOpenChange}
      design={design}
      {...heading}
      testId="together-popover"
      trigger={
        <button
          type="button"
          data-testid="together-open"
          aria-label={label}
          title={t('book.together.button')}
          className={`${DESK_BUTTON} ${iconOnly ? 'w-8 p-0' : 'pl-1.5 pr-2.5'} ${FOCUS}`}
          style={chromeButtonStyle({ open })}
        >
          {!iconOnly && <Initials initials={initials} />}
          <Users aria-hidden="true" width={16} height={16} className="shrink-0 text-[var(--book-brass-ink)]" />
        </button>
      }
    >
      {() => <TogetherBody {...together} sheet={false} />}
    </ChapterPopover>
  );
}
