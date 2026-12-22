import { Compass, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { resolveArchivalInk } from '../../config/palettes';
import type { DividerElement } from '../../domain/chapterDocument';
import { useIsDark } from '../useIsDark';
import { canEditInPlace, patcherFor, type ElementViewProps } from './viewTypes';
import { pageType } from '../../config/pageType';
import { ELEMENT_DEFAULTS } from '../../config/elementStyles';

export function DividerView(props: ElementViewProps<DividerElement>) {
  const { element, onPatch } = props;
  const editable = canEditInPlace(props);
  const isDark = useIsDark();
  const patch = patcherFor<DividerElement>('divider', onPatch);
  const { t } = useTranslation();
  const style = element.style ?? ELEMENT_DEFAULTS.divider.style;
  const ink = resolveArchivalInk(element.inkColor ?? ELEMENT_DEFAULTS.divider.inkColor, isDark).resolvedColor;
  const label = element.label ?? '';

  if (style === 'ribbon') {
    return (
      <div
        data-testid={`book-divider-${element.id}`}
        className="w-full h-full flex items-center justify-center gap-2 px-2"
      >
        <div className="flex-1 h-px" style={{ backgroundColor: ink, opacity: 0.45 }} />
        <div
          className="px-[calc(2.8*var(--ju))] py-[calc(0.7*var(--ju))] rounded-[3px] text-white font-serif font-medium tracking-[0.06em] shadow-xs flex items-center gap-1.5 max-w-[78%]"
          style={{
            backgroundColor: ink,
            fontSize: pageType(2.0),
          }}
        >
          {editable ? (
            <input
              type="text"
              value={label}
              onChange={(e) => patch({ label: e.target.value })}
              onPointerDown={(e) => e.stopPropagation()}
              placeholder={t('book.elements.divider.labelPlaceholder')}
              maxLength={80}
              className="bg-transparent border-0 outline-none text-center text-white placeholder:text-white/65 min-w-[80px]"
              style={{ fontSize: 'inherit' }}
            />
          ) : (
            <span className="truncate">
              {label.trim() || t('book.elements.divider.labelPlaceholder')}
            </span>
          )}
        </div>
        <div className="flex-1 h-px" style={{ backgroundColor: ink, opacity: 0.45 }} />
      </div>
    );
  }

  return (
    <div
      data-testid={`book-divider-${element.id}`}
      className="w-full h-full flex items-center justify-center gap-2 px-2"
      style={{ color: ink }}
    >
      <div
        className="flex-1"
        style={{
          height: style === 'minimal' ? 1 : 2,
          borderTop: `1px solid ${ink}`,
          borderBottom: style === 'compass' ? `1px solid ${ink}` : undefined,
          opacity: 0.55,
        }}
      />
      <div className="flex items-center gap-1.5 shrink-0 max-w-[70%]">
        {style === 'compass' && <Compass className="w-[calc(2.6*var(--ju))] h-[calc(2.6*var(--ju))] shrink-0" />}
        {style === 'botanical' && <Sparkles className="w-[calc(2.4*var(--ju))] h-[calc(2.4*var(--ju))] shrink-0" />}
        {editable ? (
          <input
            type="text"
            value={label}
            onChange={(e) => patch({ label: e.target.value })}
            onPointerDown={(e) => e.stopPropagation()}
            placeholder={t('book.elements.divider.labelPlaceholder')}
            maxLength={80}
            className="bg-transparent border-0 outline-none text-center uppercase tracking-[0.18em] font-semibold min-w-[70px]"
            style={{ fontSize: pageType(1.7), color: ink }}
          />
        ) : (
          label.trim() && (
            <span
              className="uppercase tracking-[0.18em] font-semibold truncate"
              style={{ fontSize: pageType(1.7) }}
            >
              {label}
            </span>
          )
        )}
      </div>
      <div
        className="flex-1"
        style={{
          height: style === 'minimal' ? 1 : 2,
          borderTop: `1px solid ${ink}`,
          borderBottom: style === 'compass' ? `1px solid ${ink}` : undefined,
          opacity: 0.55,
        }}
      />
    </div>
  );
}
