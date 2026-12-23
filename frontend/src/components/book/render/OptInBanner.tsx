import { useState } from 'react';
import { Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { JournalTripDto } from '@/lib/types';
import { FOCUS } from '../config/shell';
import { OPT_IN } from '../config/sharing';
import type { MembershipOutcome } from '../state/useChapterMembership';

export type OptInLayout = 'pill' | 'card';

interface Props {
  trip: JournalTripDto;
  layout: OptInLayout;
  chooseMembership(tripId: string, useShared: boolean): Promise<MembershipOutcome>;
  onChosen(): void;
}

/** The pill has one line, so an error takes the text's place; the card adds it below. */
function OptInMessage({ card, lead, error }: { card: boolean; lead: string; error: string | null }) {
  const { t } = useTranslation();
  const text = `${lead} ${t('book.optIn.body')}`;
  const replaced = !card && error !== null;
  return (
    <>
      <p className={`m-0 flex min-w-0 items-center gap-2 text-[13px] leading-[1.3] ${card ? '' : 'flex-1'}`} title={replaced ? error : text} {...(replaced ? { role: 'alert', 'data-testid': 'opt-in-error' } : {})}>
        <Users aria-hidden="true" width={15} height={15} className="shrink-0 self-start text-[var(--book-green-ink)]" style={card ? undefined : { alignSelf: 'center' }} />
        {replaced ? (
          <span className="truncate font-semibold" style={{ color: 'var(--book-danger-ink)' }}>
            {error}
          </span>
        ) : (
          <span className={card ? '' : 'truncate'}>
            <b className="font-semibold">{lead}</b> {t('book.optIn.body')}
          </span>
        )}
      </p>
      {card && error && (
        <p role="alert" data-testid="opt-in-error" className="m-0 text-[12.5px] font-semibold" style={{ color: 'var(--book-danger-ink)' }}>
          {error}
        </p>
      )}
    </>
  );
}

export function OptInBanner({ trip, layout, chooseMembership, onChosen }: Props) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<'failed' | 'unsaved' | null>(null);
  const owner = trip.ownerDisplayName;
  const card = layout === 'card';

  const choose = async (useShared: boolean) => {
    setBusy(true);
    setProblem(null);
    const outcome = await chooseMembership(trip.tripId, useShared);
    setBusy(false);
    if (outcome === 'ok') onChosen();
    else setProblem(outcome);
  };

  const buttonH = card ? OPT_IN.cardButtonH : OPT_IN.buttonH;
  const button = `inline-flex shrink-0 items-center justify-center rounded-full border-0 px-3.5 text-[13px] font-semibold disabled:opacity-60 ${card ? 'w-full' : ''} ${FOCUS}`;
  const lead = owner ? t('book.optIn.lead', { owner }) : t('book.optIn.leadNoOwner');
  const error = problem ? t(problem === 'unsaved' ? 'book.optIn.unsaved' : 'book.optIn.failed') : null;

  return (
    <div
      role="region"
      aria-label={t('book.optIn.label')}
      data-testid="opt-in-banner"
      data-layout={layout}
      className={card ? 'flex w-full max-w-[420px] flex-col gap-3 rounded-2xl p-3.5' : 'flex max-w-full items-center gap-3 rounded-full pl-3.5 pr-1'}
      style={{ background: 'var(--book-pop)', color: 'var(--book-ink)', boxShadow: 'var(--book-shadow-pop)', fontFamily: 'var(--font-sans)', ...(card ? {} : { height: OPT_IN.pillH }) }}
    >
      <OptInMessage card={card} lead={lead} error={error} />
      <div className={`flex gap-2 ${card ? 'flex-col' : 'shrink-0'}`}>
        <button type="button" data-testid="opt-in-join" disabled={busy} onClick={() => void choose(true)} className={button} style={{ height: buttonH, background: 'var(--book-green)', color: 'var(--book-on-green)' }}>
          {t('book.optIn.join')}
        </button>
        <button type="button" data-testid="opt-in-keep" disabled={busy} onClick={() => void choose(false)} className={button} style={{ height: buttonH, background: 'var(--book-pop)', color: 'var(--book-ink)', boxShadow: 'inset 0 0 0 1px var(--book-rule-strong)' }}>
          {t('book.optIn.keep')}
        </button>
      </div>
    </div>
  );
}
