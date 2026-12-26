import type { ReactNode } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { ELEMENT_LIMITS } from '../../config/stage';
import { resolveNotePaperTint } from '../../config/palettes';
import { createClientId, type ChecklistElement, type ChecklistItem } from '../../domain/chapterDocument';
import { canEditInPlace, canInteract, patcherFor, type ElementViewProps } from './viewTypes';
import { ElementInput } from './ElementInput';
import { useBookActions } from '../BookActionsContext';
import { FittedRows } from '../overflow/FittedRows';
import { useReadingOverflow } from '../overflow/useReadingOverflow';
import { pageType } from '../../config/pageType';
import { ELEMENT_DEFAULTS } from '../../config/elementStyles';

type Tint = ReturnType<typeof resolveNotePaperTint>;

interface ChecklistRowProps {
  item: ChecklistItem;
  hidden?: boolean;
  /** A long item goes on in the next line instead of ending with "…". */
  whole?: boolean;
  tint: Tint;
  editable?: boolean;
  interactive?: boolean;
  removable?: boolean;
  onToggle?(): void;
  onText?(text: string): void;
  onRemove?(): void;
}

/** A finger that just misses the box would open the whole list instead. */
const TOUCH_ROOM = "before:absolute before:-inset-y-[calc(0.65*var(--ju))] before:left-[calc(-1.9*var(--ju))] before:right-[calc(-2.5*var(--ju))] before:content-['']";

export function ChecklistRow({ item, hidden = false, whole = false, tint, editable = false, interactive = false, removable = false, onToggle, onText, onRemove }: ChecklistRowProps) {
  const { t } = useTranslation();
  return (
    <div data-fit-row="" className={cn('flex items-center gap-[calc(1.0*var(--ju))] min-w-0', hidden && 'invisible')}>
      <button
        type="button"
        onClick={onToggle}
        disabled={!interactive}
        aria-label={item.checked ? t('book.elements.checklist.uncheck') : t('book.elements.checklist.check')}
        className={cn(
          'shrink-0 rounded-[2px] border flex items-center justify-center transition-colors',
          interactive && 'pointer-events-auto relative z-[1] cursor-pointer',
          interactive && !editable && TOUCH_ROOM
        )}
        style={{
          width: 'calc(2.4 * var(--ju))',
          height: 'calc(2.4 * var(--ju))',
          borderColor: tint.mutedTextHex,
          backgroundColor: item.checked ? tint.mutedTextHex : 'transparent',
          color: '#FFFFFF',
        }}
      >
        {item.checked && <Check className="w-[75%] h-[75%]" strokeWidth={3} />}
      </button>

      {editable ? (
        <>
          <ElementInput
            value={item.text}
            onValue={(text) => onText?.(text)}
            placeholder={t('book.elements.checklist.itemPlaceholder')}
            maxLength={ELEMENT_LIMITS.checklistItemChars}
            className={cn(
              'flex-1 min-w-0 font-serif',
              item.checked && 'line-through opacity-60'
            )}
            style={{ fontSize: pageType(2.2), color: tint.textHex }}
          />
          {removable && (
            <button
              type="button"
              data-no-book-swipe="true"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onRemove}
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
            'flex-1 min-w-0 font-serif',
            whole ? '[overflow-wrap:anywhere]' : 'truncate',
            item.checked && 'line-through opacity-60',
            !item.text.trim() && 'opacity-45 italic'
          )}
          style={{ fontSize: pageType(2.2) }}
        >
          {item.text.trim() || t('book.elements.checklist.itemPlaceholder')}
        </span>
      )}
    </div>
  );
}

export function ChecklistHeading({ tint, children }: { tint: Tint; children: ReactNode }) {
  return (
    <div
      className="flex items-center justify-between gap-1 pb-[calc(0.6*var(--ju))] mb-[calc(0.8*var(--ju))] border-b shrink-0"
      style={{ borderColor: tint.borderHex }}
    >
      {typeof children === 'string' ? (
        <span className="uppercase font-semibold tracking-[0.14em] truncate" style={{ fontSize: pageType(1.7), color: tint.mutedTextHex }}>
          {children}
        </span>
      ) : (
        children
      )}
    </div>
  );
}

export function ChecklistRows({ children }: { children: ReactNode }) {
  return <div className="relative flex flex-col gap-[calc(0.7*var(--ju))]">{children}</div>;
}

export function ChecklistView(props: ElementViewProps<ChecklistElement>) {
  const { element, onPatch } = props;
  const editable = canEditInPlace(props);
  const interactive = canInteract(props);
  const patch = patcherFor<ChecklistElement>('checklist', onPatch);
  const { t } = useTranslation();
  const tintSpec = resolveNotePaperTint(element.tint ?? ELEMENT_DEFAULTS.checklist.tint);
  const name = element.title?.trim() || t('book.elements.checklist.titlePlaceholder');
  const openElement = useBookActions()?.openElement;
  const overflow = useReadingOverflow({
    element,
    mode: props.mode,
    name: t('book.elements.readAll'),
    open: openElement && ((origin) => openElement({ type: 'checklist', element, name }, origin)),
  });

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
    <>
      {overflow.behind}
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
        <ChecklistHeading tint={tintSpec}>
          {editable ? (
            <ElementInput
              value={element.title}
              onValue={(title) => patch({ title })}
              placeholder={t('book.elements.checklist.titlePlaceholder')}
              maxLength={ELEMENT_LIMITS.titleChars}
              className="w-full uppercase font-semibold tracking-[0.14em]"
              style={{
                fontSize: pageType(1.7),
                color: tintSpec.mutedTextHex,
              }}
            />
          ) : (
            name
          )}
        </ChecklistHeading>

        <FittedRows
          {...overflow.box}
          total={element.items.length}
          more={{ label: (count) => t('book.elements.moreStops', { count }), style: { color: tintSpec.mutedTextHex, paddingInlineStart: 'calc(3.4 * var(--ju))' } }}
        >
          {(isHidden) => (
            <ChecklistRows>
              {element.items.map((item, index) => (
                <ChecklistRow
                  key={item.id}
                  item={item}
                  hidden={!editable && isHidden(index)}
                  tint={tintSpec}
                  editable={editable}
                  interactive={interactive}
                  removable={element.items.length > 1}
                  onToggle={() => toggleItem(item.id)}
                  onText={(text) => updateItemText(item.id, text)}
                  onRemove={() => removeItem(item.id)}
                />
              ))}
            </ChecklistRows>
          )}
        </FittedRows>

        {editable && element.items.length < ELEMENT_LIMITS.checklistItems && (
          <button
            type="button"
            data-no-book-swipe="true"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={addItem}
            className="mt-[calc(0.7*var(--ju))] inline-flex shrink-0 items-center gap-1 self-start opacity-70 hover:opacity-100 cursor-pointer"
            style={{ fontSize: pageType(1.65), color: tintSpec.mutedTextHex }}
          >
            <Plus className="w-3 h-3" />
            <span>{t('book.elements.checklist.addItem')}</span>
          </button>
        )}
      </div>
      {overflow.above}
    </>
  );
}
