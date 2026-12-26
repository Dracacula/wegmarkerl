import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { ELEMENT_LIMITS } from '../../config/stage';
import type { QuoteElement } from '../../domain/chapterDocument';
import { canEditInPlace, patcherFor, type ElementViewProps } from './viewTypes';
import { ElementInput } from './ElementInput';
import { useBookActions } from '../BookActionsContext';
import { ClampedText } from '../ClampedText';
import { useReadingOverflow } from '../overflow/useReadingOverflow';
import { pageType } from '../../config/pageType';
import { ELEMENT_DEFAULTS } from '../../config/elementStyles';

export const QUOTE_TEXT = { fontSize: 'calc(2.85 * var(--ju))' } as const;

export function QuoteKicker({ ribbon = false }: { ribbon?: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center justify-between">
      <span
        aria-hidden="true"
        className="font-serif leading-none text-[var(--book-brass)] select-none"
        style={{
          fontSize: 'calc(4.8 * var(--ju))',
          marginBottom: 'calc(-1.6 * var(--ju))',
        }}
      >
        “
      </span>
      <span
        className={cn(
          'uppercase tracking-[0.16em] font-medium',
          ribbon
            ? 'px-[calc(1.4*var(--ju))] py-[calc(0.3*var(--ju))] rounded-[2px] bg-[var(--book-brass)]/18 text-[var(--book-brass)]'
            : 'text-[var(--book-ink-3)]'
        )}
        style={{ fontSize: pageType(1.45) }}
      >
        {t('book.elements.widgets.quoteKicker')}
      </span>
    </div>
  );
}

export function QuoteAttribution({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-[calc(1.1*var(--ju))] border-t border-[var(--book-rule)] pt-[calc(0.8*var(--ju))]">
      <span className="h-px w-[calc(2.4*var(--ju))] bg-[var(--book-brass)] shrink-0" aria-hidden="true" />
      {typeof children === 'string' ? (
        <span className="text-[var(--book-ink-2)] font-medium tracking-wide truncate" style={{ fontSize: pageType(1.8) }}>
          {children}
        </span>
      ) : (
        children
      )}
    </div>
  );
}

export function QuoteView(props: ElementViewProps<QuoteElement>) {
  const { element, onPatch } = props;
  const editable = canEditInPlace(props);
  const patch = patcherFor<QuoteElement>('quote', onPatch);
  const { t } = useTranslation();
  const kicker = t('book.elements.widgets.quoteKicker');
  const openElement = useBookActions()?.openElement;
  const overflow = useReadingOverflow({
    element,
    mode: props.mode,
    name: t('book.elements.readAll'),
    open: openElement && ((origin) => openElement({ type: 'quote', element, name: kicker }, origin)),
  });
  const isMinimal = element.style === 'minimal';
  const isRibbon = element.style === 'ribbon';

  return (
    <>
      {overflow.behind}
      <div
        data-widget-kind="quote"
        data-quote-style={element.style ?? ELEMENT_DEFAULTS.quote.style}
        className={cn(
          'w-full h-full flex flex-col justify-between overflow-hidden rounded-[calc(1.2*var(--ju))]',
          isMinimal
            ? 'bg-transparent border-y border-[var(--book-rule-strong)]'
            : isRibbon
              ? 'bg-[var(--book-paper-warm)] border-l-[calc(1.2*var(--ju))] border-y border-r border-l-[var(--book-brass)] border-[var(--book-rule)] shadow-xs'
              : 'bg-[var(--book-paper-warm)]/90 border border-[var(--book-rule-strong)]'
        )}
        style={{
          padding: 'calc(1.8 * var(--ju)) calc(2.4 * var(--ju))',
        }}
      >
        <QuoteKicker ribbon={isRibbon} />

        <div className="flex-1 min-h-0 py-[calc(0.6*var(--ju))]">
          {editable ? (
            <ElementInput
              multiline
              value={element.text}
              onValue={(text) => patch({ text })}
              placeholder={t('book.elements.widgets.quotePlaceholder')}
              maxLength={ELEMENT_LIMITS.quoteChars}
              className="w-full h-full resize-none font-serif italic text-[var(--book-ink)] placeholder:text-[var(--book-ink-3)]/60 leading-snug"
              style={QUOTE_TEXT}
            />
          ) : (
            <ClampedText
              className="flex flex-col justify-center"
              textClassName={cn('font-serif italic leading-snug', element.text.trim() ? 'text-[var(--book-ink)]' : 'text-[var(--book-ink-3)]/70')}
              textStyle={QUOTE_TEXT}
              onCut={overflow.box.onOverflow}
              overflow={{ ...overflow.box, more: { label: (count) => t('book.elements.moreLines', { count }) } }}
            >
              {element.text.trim() || t('book.elements.widgets.quotePlaceholder')}
            </ClampedText>
          )}
        </div>

        <QuoteAttribution>
          {editable ? (
            <ElementInput
              value={element.attribution}
              onValue={(attribution) => patch({ attribution })}
              placeholder={t('book.elements.widgets.quoteAttributionPlaceholder')}
              maxLength={ELEMENT_LIMITS.quoteAttributionChars}
              className="w-full text-[var(--book-ink-2)] placeholder:text-[var(--book-ink-3)]/55 font-medium tracking-wide"
              style={{ fontSize: pageType(1.8) }}
            />
          ) : (
            element.attribution?.trim() || t('book.elements.widgets.quoteAttributionPlaceholder')
          )}
        </QuoteAttribution>
      </div>
      {overflow.above}
    </>
  );
}
