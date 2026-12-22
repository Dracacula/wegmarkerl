import { Check, Plus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { ELEMENT_LIMITS } from '../../config/stage';
import { resolveNotePaperTint } from '../../config/palettes';
import { createClientId, type ChecklistElement } from '../../domain/chapterDocument';
import { canEditInPlace, canInteract, patcherFor, type ElementViewProps } from './viewTypes';
import { pageType } from '../../config/pageType';
import { ELEMENT_DEFAULTS } from '../../config/elementStyles';

export function ChecklistView(props: ElementViewProps<ChecklistElement>) {
  const { element, onPatch } = props;
  const editable = canEditInPlace(props);
  const interactive = canInteract(props);
  const patch = patcherFor<ChecklistElement>('checklist', onPatch);
  const { t } = useTranslation();
  const tintSpec = resolveNotePaperTint(element.tint ?? ELEMENT_DEFAULTS.checklist.tint);

  const toggleItem = (itemId: string) => {
    if (!interactive) return;
    patch({
      items: element.items.map((item) =>
        item.id === itemId ? { ...item, checked: !item.checked } : item
      ),
    });
  };

  const updateItemText = (itemId: string, text: string) => {
    patch({
      items: element.items.map((item) =>
        item.id === itemId ? { ...item, text } : item
      ),
    });
  };

  const addItem = () => {
    if (element.items.length >= ELEMENT_LIMITS.checklistItems) return;
    patch({
      items: [...element.items, { id: createClientId(), text: '', checked: false }],
    });
  };

  const removeItem = (itemId: string) => {
    patch({
      items: element.items.filter((item) => item.id !== itemId),
    });
  };

  return (
    <div
      data-testid={`book-checklist-${element.id}`}
      className="w-full h-full rounded-[calc(0.9*var(--ju))] shadow-[var(--book-shadow-photo)] flex flex-col overflow-hidden"
      style={{
        backgroundColor: tintSpec.bgHex,
        border: `1px solid ${tintSpec.borderHex}`,
        color: tintSpec.textHex,
        padding: 'calc(1.6 * var(--ju)) calc(1.9 * var(--ju))',
      }}
    >
      <div
        className="flex items-center justify-between gap-1 pb-[calc(0.6*var(--ju))] mb-[calc(0.8*var(--ju))] border-b shrink-0"
        style={{ borderColor: tintSpec.borderHex }}
      >
        {editable ? (
          <input
            type="text"
            value={element.title ?? ''}
            onChange={(e) => patch({ title: e.target.value })}
            onPointerDown={(e) => e.stopPropagation()}
            placeholder={t('book.elements.checklist.titlePlaceholder')}
            maxLength={ELEMENT_LIMITS.titleChars}
            className="w-full bg-transparent border-0 outline-none uppercase font-semibold tracking-[0.14em]"
            style={{
              fontSize: pageType(1.7),
              color: tintSpec.mutedTextHex,
            }}
          />
        ) : (
          <span
            className="uppercase font-semibold tracking-[0.14em] truncate"
            style={{
              fontSize: pageType(1.7),
              color: tintSpec.mutedTextHex,
            }}
          >
            {element.title?.trim() || t('book.elements.checklist.titlePlaceholder')}
          </span>
        )}
      </div>

      <div className="flex-1 min-h-0 flex flex-col gap-[calc(0.7*var(--ju))] overflow-hidden">
        {element.items.map((item) => (
          <div key={item.id} className="flex items-center gap-[calc(1.0*var(--ju))] min-w-0">
            <button
              type="button"
              data-no-book-swipe="true"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => toggleItem(item.id)}
              disabled={!interactive}
              aria-label={item.checked ? t('book.elements.checklist.uncheck') : t('book.elements.checklist.check')}
              className={cn(
                'shrink-0 rounded-[2px] border flex items-center justify-center transition-colors',
                interactive && 'cursor-pointer'
              )}
              style={{
                width: 'calc(2.4 * var(--ju))',
                height: 'calc(2.4 * var(--ju))',
                borderColor: tintSpec.mutedTextHex,
                backgroundColor: item.checked ? tintSpec.mutedTextHex : 'transparent',
                color: '#FFFFFF',
              }}
            >
              {item.checked && <Check className="w-[75%] h-[75%]" strokeWidth={3} />}
            </button>

            {editable ? (
              <>
                <input
                  type="text"
                  value={item.text}
                  onChange={(e) => updateItemText(item.id, e.target.value)}
                  onPointerDown={(e) => e.stopPropagation()}
                  placeholder={t('book.elements.checklist.itemPlaceholder')}
                  maxLength={ELEMENT_LIMITS.checklistItemChars}
                  className={cn(
                    'flex-1 min-w-0 bg-transparent border-0 outline-none font-serif',
                    item.checked && 'line-through opacity-60'
                  )}
                  style={{ fontSize: pageType(2.2), color: tintSpec.textHex }}
                />
                {element.items.length > 1 && (
                  <button
                    type="button"
                    data-no-book-swipe="true"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => removeItem(item.id)}
                    aria-label={t('book.elements.toolbar.delete')}
                    className="opacity-50 hover:opacity-100 cursor-pointer shrink-0"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </>
            ) : (
              <span
                className={cn(
                  'flex-1 min-w-0 truncate font-serif',
                  item.checked && 'line-through opacity-60',
                  !item.text.trim() && 'opacity-45 italic'
                )}
                style={{ fontSize: pageType(2.2) }}
              >
                {item.text.trim() || t('book.elements.checklist.itemPlaceholder')}
              </span>
            )}
          </div>
        ))}

        {editable && element.items.length < ELEMENT_LIMITS.checklistItems && (
          <button
            type="button"
            data-no-book-swipe="true"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={addItem}
            className="mt-auto inline-flex items-center gap-1 self-start opacity-70 hover:opacity-100 cursor-pointer"
            style={{ fontSize: pageType(1.65), color: tintSpec.mutedTextHex }}
          >
            <Plus className="w-3 h-3" />
            <span>{t('book.elements.checklist.addItem')}</span>
          </button>
        )}
      </div>
    </div>
  );
}
