import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { EyeOff, Link2, TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SHARE_LINKS } from '../config/sharing';
import { addDays } from '../domain/chapterSharing';
import { radioArrowTarget } from './radioArrowTarget';
import { FIELD, FIELD_STYLE, LABEL, PILL_GREEN, SUBTLE, WIDE_BUTTON } from './sharingStyles';
import { FOCUS } from '../config/shell';

interface Props {
  today: string;
  sheet: boolean;
  creating: boolean;
  failed: boolean;
  create(label: string, expiresOn: string | null): Promise<boolean>;
}

type Expiry = 'none' | 'date';

const OPTIONS: readonly Expiry[] = ['none', 'date'];

function ExpiryChoice({ value, sheet, onChange }: { value: Expiry; sheet: boolean; onChange(next: Expiry): void }) {
  const { t } = useTranslation();
  const move = (event: KeyboardEvent<HTMLButtonElement>, from: number) => {
    const next = radioArrowTarget(event, OPTIONS, from);
    if (next === null) return;
    onChange(next);
    event.currentTarget.parentElement?.querySelector<HTMLElement>(`[data-expiry="${next}"]`)?.focus();
  };

  return (
    <div role="radiogroup" aria-labelledby="share-expiry-label" className="grid grid-cols-2 gap-0.5 rounded-full p-[3px]" style={{ background: 'var(--book-rule)' }}>
      {OPTIONS.map((option, index) => {
        const on = option === value;
        return (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            data-expiry={option}
            data-testid={`share-expiry-choice-${option}`}
            onClick={() => onChange(option)}
            onKeyDown={(event) => move(event, index)}
            className={`rounded-full border-0 px-2 text-[13px] ${sheet ? 'h-11' : 'h-8'} ${on ? 'font-semibold' : 'bg-transparent font-medium text-[var(--book-ink-3)]'} ${FOCUS}`}
            style={on ? { background: 'var(--book-pop)', color: 'var(--book-ink)', boxShadow: '0 0 0 1px var(--book-rule-strong), 0 1px 2px rgb(40 30 10/.12)' } : undefined}
          >
            {t(option === 'none' ? 'book.share.noExpiry' : 'book.share.pickDate')}
          </button>
        );
      })}
    </div>
  );
}

export function ShareLinkForm({ today, sheet, creating, failed, create }: Props) {
  const { t } = useTranslation();
  const [label, setLabel] = useState('');
  const [expiry, setExpiry] = useState<Expiry>('none');
  const [date, setDate] = useState('');
  const needsDate = expiry === 'date' && !date;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (creating || needsDate) return;
    if (await create(label, expiry === 'date' ? date : null)) {
      setLabel('');
      setExpiry('none');
      setDate('');
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3.5" data-testid="share-form">
      <div>
        <label htmlFor="share-link-name" className={LABEL}>
          {t('book.share.linkName')} <span className="font-normal text-[var(--book-ink-3)]">{t('book.share.optional')}</span>
        </label>
        <input
          id="share-link-name"
          data-testid="share-link-name"
          type="text"
          maxLength={SHARE_LINKS.labelMaxChars}
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          placeholder={t('book.share.namePlaceholder')}
          className={FIELD(sheet)}
          style={FIELD_STYLE}
        />
      </div>

      <div>
        <span id="share-expiry-label" className={LABEL}>
          {t('book.share.expiry')}
        </span>
        <ExpiryChoice value={expiry} sheet={sheet} onChange={setExpiry} />
        {expiry === 'date' && (
          <input
            type="date"
            data-testid="share-expiry-date"
            aria-label={t('book.share.dateLabel')}
            min={addDays(today, 1)}
            value={date}
            onChange={(event) => setDate(event.target.value)}
            className={`${FIELD(sheet)} mt-2`}
            style={FIELD_STYLE}
          />
        )}
      </div>

      {failed && (
        <div role="alert" data-testid="share-create-error" className="flex items-start gap-2 rounded-xl px-3 py-2.5 text-[13px]" style={{ background: 'var(--book-danger-soft)', color: 'var(--book-danger-ink)' }}>
          <TriangleAlert aria-hidden="true" width={15} height={15} className="mt-0.5 shrink-0" />
          <span>
            <b className="block font-semibold">{t('book.share.createFailedTitle')}</b>
            {t('book.share.createFailedHint')}
          </span>
        </div>
      )}

      <button
        type="submit"
        data-testid="share-create"
        aria-disabled={creating || needsDate}
        disabled={creating || needsDate}
        className={WIDE_BUTTON(sheet)}
        style={{ ...PILL_GREEN, opacity: creating ? 0.7 : undefined }}
      >
        {!creating && !failed && <Link2 aria-hidden="true" width={15} height={15} />}
        {creating ? t('book.share.creating') : failed ? t('book.share.retry') : t('book.share.create')}
      </button>

      <p className={`m-0 flex items-center gap-2 ${SUBTLE}`}>
        <EyeOff aria-hidden="true" width={14} height={14} className="shrink-0" />
        {t('book.share.skipsUpcoming')}
      </p>
    </form>
  );
}
