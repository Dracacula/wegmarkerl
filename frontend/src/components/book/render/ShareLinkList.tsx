import { useEffect, useRef } from 'react';
import { Check, Copy, Link2, Unlink } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ShareLinkDto } from '@/lib/types';
import { FOCUS } from '../config/shell';
import { SHARE_LINKS } from '../config/sharing';
import type { ChapterLinks } from '../state/useChapterLinks';
import { formatPageDate } from './pageDates';
import { PILL, PILL_COPIED, PILL_DANGER, PILL_OUTLINE, SUBTLE } from './sharingStyles';

type Links = ChapterLinks;

const SHORT = { day: 'numeric', month: 'short' } as const;

function ConfirmRevoke({ link, name, links, sheet }: { link: ShareLinkDto; name: string; links: Links; sheet: boolean }) {
  const { t } = useTranslation();
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => keep.current?.focus(), []);
  return (
    <div role="group" aria-label={t('book.share.revokeTitle', { name })} data-testid="share-revoke-confirm" className="flex flex-col gap-2 rounded-xl px-3 py-2.5 text-[13px]" style={{ background: 'var(--book-danger-soft)' }}>
      <div>
        <b className="block font-semibold text-[var(--book-ink)]">{t('book.share.revokeTitle', { name })}</b>
        <span className="text-[var(--book-ink-2)]">{t('book.share.revokeBody')}</span>
      </div>
      {links.revokeFailedId === link.id && (
        <p role="alert" className="m-0 font-semibold" style={{ color: 'var(--book-danger-ink)' }}>
          {t('book.share.revokeFailed')}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <button ref={keep} type="button" data-testid="share-revoke-keep" onClick={links.keep} className={PILL(sheet)} style={PILL_OUTLINE}>
          {t('book.share.keep')}
        </button>
        <button type="button" data-testid="share-revoke-confirm-yes" onClick={() => void links.revoke(link.id)} className={PILL(sheet)} style={PILL_DANGER}>
          {t('book.share.revoke')}
        </button>
      </div>
    </div>
  );
}

function Row({ link, links, sheet }: { link: ShareLinkDto; links: Links; sheet: boolean }) {
  const { t, i18n } = useTranslation();
  const name = link.label;
  const untitled = name === t('book.share.untitled');
  const created = formatPageDate(link.createdAt, i18n.language, SHORT);
  const expires = link.expiresAt ? formatPageDate(link.expiresAt, i18n.language, SHORT) : '';
  const copied = links.copiedId === link.id;

  if (links.confirmingId === link.id) return <ConfirmRevoke link={link} name={name} links={links} sheet={sheet} />;
  return (
    <div className="flex items-center gap-2.5" data-testid="share-link-row" data-link-id={link.id}>
      <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full text-[var(--book-brass-ink)]" style={{ background: 'var(--book-brass-soft)' }}>
        <Link2 width={14} height={14} />
      </span>
      <span className="min-w-0 flex-1">
        <b className={`block break-words text-[13px] font-semibold leading-tight text-[var(--book-ink)] ${untitled ? 'italic' : ''}`}>{name}</b>
        <small className={`block break-words ${SUBTLE} text-[11.5px]`}>{expires ? t('book.share.createdExpires', { date: created, expires }) : t('book.share.created', { date: created })}</small>
      </span>
      <button
        type="button"
        data-testid="share-copy"
        data-copy-for={link.id}
        aria-label={t('book.share.copyAria', { name })}
        onClick={() => void links.copy(link)}
        className={PILL(sheet)}
        style={copied ? PILL_COPIED : PILL_OUTLINE}
      >
        {copied ? <Check aria-hidden="true" width={14} height={14} /> : <Copy aria-hidden="true" width={14} height={14} />}
        {copied ? t('book.share.copied') : t('book.share.copy')}
      </button>
      <button
        type="button"
        data-testid="share-revoke"
        aria-label={t('book.share.revokeAria', { name })}
        title={t('book.share.revoke')}
        onClick={() => links.askRevoke(link.id)}
        className={`grid shrink-0 place-items-center rounded-full border-0 bg-transparent p-0 text-[var(--book-ink-3)] ${sheet ? 'size-11' : 'size-8'} ${FOCUS}`}
      >
        <Unlink aria-hidden="true" width={16} height={16} />
      </button>
    </div>
  );
}

interface ListProps {
  links: Links;
  sheet: boolean;
  title: string;
  intro?: string;
}

export function ShareLinkList({ links, sheet, title, intro }: ListProps) {
  const { t } = useTranslation();
  const { createdId } = links;
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (createdId) list.current?.querySelector<HTMLElement>(`[data-copy-for="${createdId}"]`)?.focus();
  }, [createdId]);

  const showIntro = Boolean(intro) && links.links.length > 0 && !links.listFailed;
  const scrolls = links.links.length >= SHARE_LINKS.scrollFrom;
  return (
    <section aria-labelledby="share-list-title" className="mt-4 border-0 border-t border-solid pt-3.5" style={{ borderColor: 'var(--book-rule-strong)' }}>
      <h3 id="share-list-title" className={`m-0 ${showIntro ? 'mb-1' : 'mb-2.5'} flex items-center gap-2 text-[13px] font-semibold text-[var(--book-ink)]`}>
        {title}
        {links.links.length > 0 && <span className="font-numeric text-xs font-medium text-[var(--book-ink-3)]">{links.links.length}</span>}
      </h3>
      {showIntro && <p className={`m-0 mb-2.5 ${SUBTLE}`}>{intro}</p>}
      <p role="status" className="sr-only">
        {links.copiedId ? t('book.share.copied') : ''}
      </p>
      {links.copyFailed && (
        <p role="alert" className="m-0 mb-2 text-[12.5px] font-semibold" style={{ color: 'var(--book-danger-ink)' }}>
          {t('book.share.copyFailed')}
        </p>
      )}
      {links.loading ? (
        <div aria-hidden="true" data-testid="share-links-loading" className="flex flex-col gap-3">
          {[0, 1].map((row) => (
            <div key={row} className="flex items-center gap-2.5">
              <span className="size-8 shrink-0 animate-pulse rounded-full" style={{ background: 'var(--book-rule)' }} />
              <span className="flex flex-1 flex-col gap-1.5">
                <span className="h-2.5 w-4/5 animate-pulse rounded-full" style={{ background: 'var(--book-rule)' }} />
                <span className="h-2.5 w-3/5 animate-pulse rounded-full" style={{ background: 'var(--book-rule)' }} />
              </span>
              <span className="h-8 w-16 animate-pulse rounded-full" style={{ background: 'var(--book-rule)' }} />
            </div>
          ))}
        </div>
      ) : links.listFailed ? (
        <div role="alert" data-testid="share-links-error" className="flex items-center justify-between gap-3 text-[13px]" style={{ color: 'var(--book-danger-ink)' }}>
          {t('book.share.listFailed')}
          <button type="button" onClick={links.reload} className={PILL(sheet)} style={PILL_OUTLINE}>
            {t('book.share.reload')}
          </button>
        </div>
      ) : links.links.length === 0 ? (
        <p data-testid="share-links-empty" className={`m-0 ${SUBTLE} text-[13px]`}>
          {t('book.share.empty')}
        </p>
      ) : (
        <div ref={list} data-testid="share-links" className={`flex flex-col gap-3 ${scrolls ? 'max-h-[236px] overflow-y-auto overscroll-contain pr-1' : ''}`}>
          {links.links.map((link) => (
            <Row key={link.id} link={link} links={links} sheet={sheet} />
          ))}
        </div>
      )}
    </section>
  );
}
