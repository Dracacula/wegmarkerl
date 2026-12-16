import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  Anchor,
  Check,
  Compass,
  Globe2,
  GripHorizontal,
  Image as ImageIcon,
  Mountain,
  Palette,
  Sailboat,
  Trash2,
  X,
} from 'lucide-react';
import { Button, Dialog } from '@/components/ui';
import { api } from '@/lib/api';
import type {
  JournalBookCoverDto,
  JournalCoverColor,
  JournalCoverEmblem,
  JournalTripDto,
  SaveJournalCoverRequest,
} from '@/lib/types';
import { cn } from '@/lib/utils';
import { computeJournalYearRange } from './journalPagination';

const COVER_COLORS: readonly {
  id: JournalCoverColor;
  swatch: string;
  labelKey: string;
}[] = [
  { id: 'forest', swatch: '#254b38', labelKey: 'atlas.journal.cover.colors.forest' },
  { id: 'burgundy', swatch: '#6c1f2b', labelKey: 'atlas.journal.cover.colors.burgundy' },
  { id: 'navy', swatch: '#1e3554', labelKey: 'atlas.journal.cover.colors.navy' },
  { id: 'linen', swatch: '#d9cbb6', labelKey: 'atlas.journal.cover.colors.linen' },
];

const COVER_EMBLEMS: readonly {
  id: JournalCoverEmblem;
  labelKey: string;
  Icon: typeof Compass;
}[] = [
  { id: 'compass', labelKey: 'atlas.journal.cover.emblems.compass', Icon: Compass },
  { id: 'globe', labelKey: 'atlas.journal.cover.emblems.globe', Icon: Globe2 },
  { id: 'anchor', labelKey: 'atlas.journal.cover.emblems.anchor', Icon: Anchor },
  { id: 'mountains', labelKey: 'atlas.journal.cover.emblems.mountains', Icon: Mountain },
  { id: 'sailboat', labelKey: 'atlas.journal.cover.emblems.sailboat', Icon: Sailboat },
];

function CoverEmblemOrnament({
  emblem,
  goldFoil,
  embossed,
}: {
  emblem: JournalCoverEmblem;
  goldFoil: boolean;
  embossed: boolean;
}) {
  const strokeOpacity = goldFoil ? 0.92 : 0.72;
  const filterStyle = embossed
    ? { filter: 'drop-shadow(0 1px 0 rgba(255,255,255,0.16)) drop-shadow(0 -1px 1px rgba(0,0,0,0.45))' }
    : undefined;

  const innerIcon = (() => {
    switch (emblem) {
      case 'compass':
        return (
          <g>
            <circle cx="50" cy="50" r="24" strokeWidth="1.5" />
            <circle cx="50" cy="50" r="18" strokeWidth="0.9" strokeDasharray="2 2" />
            <polygon points="50,18 54,46 50,50 46,46" fill="currentColor" stroke="none" />
            <polygon points="50,82 54,54 50,50 46,54" fill="currentColor" fillOpacity="0.45" stroke="none" />
            <polygon points="18,50 46,46 50,50 46,54" fill="currentColor" fillOpacity="0.45" stroke="none" />
            <polygon points="82,50 54,46 50,50 54,54" fill="currentColor" stroke="none" />
            <polygon points="32,32 48,46 46,48" fill="currentColor" fillOpacity="0.5" stroke="none" />
            <polygon points="68,32 54,48 52,46" fill="currentColor" fillOpacity="0.5" stroke="none" />
            <polygon points="32,68 46,52 48,54" fill="currentColor" fillOpacity="0.5" stroke="none" />
            <polygon points="68,68 52,54 54,52" fill="currentColor" fillOpacity="0.5" stroke="none" />
            <circle cx="50" cy="50" r="3" fill="currentColor" />
          </g>
        );
      case 'globe':
        return (
          <g>
            <circle cx="50" cy="50" r="22" strokeWidth="1.7" />
            <ellipse cx="50" cy="50" rx="10" ry="22" strokeWidth="1.2" />
            <line x1="28" y1="50" x2="72" y2="50" strokeWidth="1.2" />
            <path d="M32 39 Q50 44 68 39" strokeWidth="1.1" />
            <path d="M32 61 Q50 56 68 61" strokeWidth="1.1" />
          </g>
        );
      case 'anchor':
        return (
          <g strokeLinecap="round" strokeLinejoin="round">
            <circle cx="50" cy="30" r="5" strokeWidth="1.8" />
            <line x1="50" y1="35" x2="50" y2="70" strokeWidth="2.1" />
            <line x1="38" y1="43" x2="62" y2="43" strokeWidth="1.8" />
            <path d="M32 58 C34 69, 44 72, 50 72 C56 72, 66 69, 68 58" strokeWidth="2.1" />
            <path d="M29 61 L32 57 L36 60" strokeWidth="1.6" />
            <path d="M64 60 L68 57 L71 61" strokeWidth="1.6" />
          </g>
        );
      case 'mountains':
        return (
          <g strokeLinecap="round" strokeLinejoin="round">
            <path d="M22 66 L40 36 L52 54 L62 40 L78 66 Z" strokeWidth="1.8" />
            <path d="M34 46 L40 49 L45 45" strokeWidth="1.2" />
            <path d="M57 48 L62 50 L67 47" strokeWidth="1.2" />
            <circle cx="67" cy="31" r="4" strokeWidth="1.3" />
          </g>
        );
      case 'sailboat':
        return (
          <g strokeLinecap="round" strokeLinejoin="round">
            <line x1="50" y1="24" x2="50" y2="62" strokeWidth="1.8" />
            <path d="M50 26 L68 56 L50 56 Z" fill="currentColor" fillOpacity="0.22" strokeWidth="1.6" />
            <path d="M47 32 L33 56 L47 56 Z" fill="currentColor" fillOpacity="0.12" strokeWidth="1.5" />
            <path d="M28 62 L72 62 L65 70 L35 70 Z" strokeWidth="1.8" />
            <path d="M24 75 Q37 72 50 75 T76 75" strokeWidth="1.2" />
          </g>
        );
    }
  })();

  return (
    <svg
      viewBox="0 0 100 100"
      className="w-16 h-16 sm:w-20 sm:h-20"
      fill="none"
      stroke="currentColor"
      strokeOpacity={strokeOpacity}
      style={filterStyle}
      aria-hidden="true"
    >
      {/* Ornate botanical filigree outer wreath */}
      <circle cx="50" cy="50" r="34" strokeWidth="1" strokeDasharray="4 3" strokeOpacity="0.55" />
      <path d="M50 11 L52 16 L50 18 L48 16 Z" fill="currentColor" stroke="none" />
      <path d="M50 89 L52 84 L50 82 L48 84 Z" fill="currentColor" stroke="none" />
      <path d="M11 50 L16 48 L18 50 L16 52 Z" fill="currentColor" stroke="none" />
      <path d="M89 50 L84 48 L82 50 L84 52 Z" fill="currentColor" stroke="none" />
      {innerIcon}
    </svg>
  );
}

function CornerFlourish({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 28"
      className={cn('w-6 h-6 pointer-events-none', className)}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
      aria-hidden="true"
    >
      <path d="M2 16 C2 6, 6 2, 16 2" />
      <path d="M2 22 C6 18, 10 14, 10 8 C10 5, 8 4, 6 6 C4 8, 6 11, 9 11" strokeOpacity="0.8" />
      <circle cx="19" cy="4" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="4" cy="19" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

function CoverSwitch({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-2 py-1 cursor-pointer select-none">
      <span className="text-xs font-medium text-[var(--ink-primary)]">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative inline-flex h-5 w-9 shrink-0 rounded-full border transition-colors cursor-pointer',
          checked
            ? 'bg-[var(--walk-accent)] border-[var(--walk-accent)]'
            : 'bg-[var(--surface-inset)] border-[var(--border-strong)]'
        )}
      >
        <span
          className={cn(
            'pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-sm transform transition-transform mt-[1px]',
            checked ? 'translate-x-[17px]' : 'translate-x-[1px]'
          )}
        />
      </button>
    </label>
  );
}

export interface JournalBookCoverProps {
  cover: JournalBookCoverDto;
  trips: readonly JournalTripDto[];
  scratchedCount: number;
  editingCover: boolean;
  isMobile: boolean;
  onOpenBook: () => void;
  onCloseEditor: () => void;
  onChangeCover: (next: SaveJournalCoverRequest) => void;
}

export function JournalBookCover({
  cover,
  trips,
  scratchedCount,
  editingCover,
  isMobile,
  onOpenBook,
  onCloseEditor,
  onChangeCover,
}: JournalBookCoverProps) {
  const { t } = useTranslation();
  const [photoDialogOpen, setPhotoDialogOpen] = useState(false);

  // Draggable floating panel offset on desktop
  const [panelOffset, setPanelOffset] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });
  const panelDragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const drag = panelDragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      setPanelOffset({
        x: Math.max(-16, Math.min(window.innerWidth - 280, drag.origX + (e.clientX - drag.startClientX))),
        y: Math.max(-16, Math.min(window.innerHeight - 240, drag.origY + (e.clientY - drag.startClientY))),
      });
    };
    const onPointerUp = (e: PointerEvent) => {
      if (panelDragRef.current?.pointerId === e.pointerId) {
        panelDragRef.current = null;
      }
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, []);

  const handlePanelDragStart = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (isMobile) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      panelDragRef.current = {
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        origX: panelOffset.x,
        origY: panelOffset.y,
      };
    },
    [isMobile, panelOffset.x, panelOffset.y]
  );

  const yearRange = useMemo(() => computeJournalYearRange(trips), [trips]);
  const defaultSubtitle = yearRange
    ? yearRange.minYear === yearRange.maxYear
      ? String(yearRange.minYear)
      : t('atlas.journal.yearRange', {
          start: yearRange.minYear,
          end: yearRange.maxYear,
        })
    : '';

  const displayTitle = cover.title.trim() || t('atlas.journal.title');
  const displaySubtitle = cover.subtitle.trim() || defaultSubtitle;

  const allTripPhotos = useMemo(() => {
    const list: { id: string; label: string; tripTitle: string }[] = [];
    for (const trip of trips) {
      for (const img of trip.images) {
        list.push({ id: img.id, label: img.label || trip.title, tripTitle: trip.title });
      }
    }
    return list;
  }, [trips]);

  const patchCover = useCallback(
    (patch: Partial<SaveJournalCoverRequest>) => {
      onChangeCover({
        coverColor: cover.coverColor,
        emblem: cover.emblem,
        title: cover.title,
        subtitle: cover.subtitle,
        coverPhotoAttachmentId: cover.coverPhotoAttachmentId,
        goldFoil: cover.goldFoil,
        embossed: cover.embossed,
        ...patch,
      });
    },
    [cover, onChangeCover]
  );

  const colorClass = `journal-cover-${cover.coverColor}`;

  const editorBody = (
    <div className="space-y-3.5 text-left">
      {/* Cover color swatches */}
      <div>
        <div className="text-[11px] font-semibold text-[var(--ink-secondary)] mb-1.5">
          {t('atlas.journal.cover.colorLabel')}
        </div>
        <div className="flex items-center gap-2">
          {COVER_COLORS.map((swatch) => {
            const active = cover.coverColor === swatch.id;
            return (
              <button
                key={swatch.id}
                type="button"
                aria-label={t(swatch.labelKey)}
                aria-pressed={active}
                onClick={() => patchCover({ coverColor: swatch.id })}
                className={cn(
                  'h-8 w-8 rounded-lg border-2 inline-flex items-center justify-center cursor-pointer transition-transform',
                  active
                    ? 'border-[var(--journal-handle-brass)] scale-105 ring-2 ring-[var(--journal-handle-brass)]/35'
                    : 'border-[var(--border-subtle)] hover:scale-105'
                )}
                style={{ backgroundColor: swatch.swatch }}
              >
                {active && (
                  <Check
                    className={cn(
                      'h-4 w-4',
                      swatch.id === 'linen' ? 'text-[#3c2f1f]' : 'text-white'
                    )}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Book emblem icon */}
      <div>
        <div className="text-[11px] font-semibold text-[var(--ink-secondary)] mb-1.5">
          {t('atlas.journal.cover.emblemLabel')}
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {COVER_EMBLEMS.map(({ id, labelKey, Icon }) => {
            const active = cover.emblem === id;
            return (
              <button
                key={id}
                type="button"
                aria-label={t(labelKey)}
                aria-pressed={active}
                onClick={() => patchCover({ emblem: id })}
                className={cn(
                  'h-9 rounded-lg border inline-flex items-center justify-center cursor-pointer transition-colors',
                  active
                    ? 'border-[var(--route-primary)] bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                    : 'border-[var(--border-subtle)] bg-[var(--journal-paper)] text-[var(--ink-secondary)] hover:border-[var(--journal-handle-brass)]'
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </div>

      {/* Title & Subtitle */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-semibold text-[var(--ink-secondary)]">
          {t('atlas.journal.cover.titleSubtitleLabel')}
        </div>
        <input
          type="text"
          value={cover.title}
          maxLength={80}
          placeholder={t('atlas.journal.title')}
          aria-label={t('atlas.journal.cover.titleInputAria')}
          onChange={(e) => patchCover({ title: e.target.value })}
          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--journal-paper)] px-2.5 py-1.5 text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--route-primary)]"
        />
        <input
          type="text"
          value={cover.subtitle}
          maxLength={80}
          placeholder={defaultSubtitle || t('atlas.journal.cover.subtitlePlaceholder')}
          aria-label={t('atlas.journal.cover.subtitleInputAria')}
          onChange={(e) => patchCover({ subtitle: e.target.value })}
          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--journal-paper)] px-2.5 py-1.5 text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--route-primary)]"
        />
      </div>

      {/* Cover photo */}
      <div>
        <div className="text-[11px] font-semibold text-[var(--ink-secondary)] mb-1.5">
          {t('atlas.journal.cover.photoLabel')}
        </div>
        <div className="flex items-center gap-2.5">
          <div className="h-12 w-12 shrink-0 rounded-lg overflow-hidden border border-[var(--border-subtle)] bg-[var(--surface-inset)] flex items-center justify-center">
            {cover.coverPhotoAttachmentId ? (
              <img
                src={api.attachments.url(cover.coverPhotoAttachmentId)}
                alt=""
                className="w-full h-full object-cover"
              />
            ) : (
              <ImageIcon className="h-5 w-5 text-[var(--ink-muted)]" aria-hidden="true" />
            )}
          </div>
          <div className="flex-1 flex flex-col gap-1">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setPhotoDialogOpen(true)}
              className="h-7 text-[11px] justify-start px-2.5"
            >
              <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {cover.coverPhotoAttachmentId
                  ? t('atlas.journal.cover.changePhoto')
                  : t('atlas.journal.cover.choosePhoto')}
              </span>
            </Button>
            {cover.coverPhotoAttachmentId && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => patchCover({ coverPhotoAttachmentId: null })}
                className="h-7 text-[11px] justify-start px-2.5 text-[var(--danger)] hover:bg-[var(--danger-soft)]"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('atlas.journal.cover.removePhoto')}</span>
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Foil & Emboss switches */}
      <div className="pt-1 border-t border-[var(--border-subtle)]">
        <div className="text-[11px] font-semibold text-[var(--ink-secondary)] mb-1">
          {t('atlas.journal.cover.embossingLabel')}
        </div>
        <CoverSwitch
          checked={cover.goldFoil}
          label={t('atlas.journal.cover.goldFoil')}
          onChange={(goldFoil) => patchCover({ goldFoil })}
        />
        <CoverSwitch
          checked={cover.embossed}
          label={t('atlas.journal.cover.reliefEmboss')}
          onChange={(embossed) => patchCover({ embossed })}
        />
      </div>
    </div>
  );

  return (
    <div
      data-testid="journal-closed-book-stage"
      className="relative flex-1 min-h-0 w-full flex flex-col items-center justify-center px-4 py-3 overflow-hidden"
    >
      {/* Floating draggable left cover editor overlay on desktop */}
      {editingCover && !isMobile && (
        <aside
          aria-label={t('atlas.journal.cover.editorTitle')}
          data-testid="journal-cover-editor"
          className="journal-toolbox-surface absolute left-4 top-4 z-30 w-[236px] max-h-[calc(100%-32px)] rounded-2xl flex flex-col overflow-hidden"
          style={{
            transform: `translate(${panelOffset.x}px, ${panelOffset.y}px)`,
          }}
        >
          <div
            onPointerDown={handlePanelDragStart}
            className="flex flex-col items-center pt-1.5 pb-2 px-3 border-b border-[var(--border-subtle)] cursor-grab active:cursor-grabbing select-none"
          >
            <GripHorizontal
              className="h-3.5 w-5 text-[var(--ink-faint)] mb-0.5"
              aria-hidden="true"
            />
            <div className="w-full flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]">
                <Palette className="h-3.5 w-3.5 text-[var(--walk-ink)]" aria-hidden="true" />
                {t('atlas.journal.cover.editorTitle')}
              </span>
              <button
                type="button"
                aria-label={t('common.close')}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={onCloseEditor}
                className="h-6 w-6 rounded-full inline-flex items-center justify-center text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
          <div className="p-3 overflow-y-auto overscroll-contain">{editorBody}</div>
        </aside>
      )}

      {/* Centered Hardcover Closed Book */}
      <div className="relative flex-1 min-h-0 w-full flex items-center justify-center">
        <div
          role={editingCover ? undefined : 'button'}
          tabIndex={editingCover ? undefined : 0}
          aria-label={editingCover ? undefined : t('atlas.journal.openBook')}
          data-testid="journal-closed-book"
          onClick={() => {
            if (!editingCover) onOpenBook();
          }}
          onKeyDown={(e) => {
            if (!editingCover && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              onOpenBook();
            }
          }}
          className={cn(
            'journal-cover-book relative h-full max-h-[590px] w-auto max-w-[92vw] select-none flex flex-col',
            colorClass,
            !cover.goldFoil && 'journal-cover-no-gold',
            cover.embossed && 'journal-cover-embossed',
            !editingCover && 'cursor-pointer hover:-translate-y-0.5'
          )}
          style={{ color: 'var(--cover-ink)' }}
        >
          {/* Peeking bookmark ribbon */}
          <div
            aria-hidden="true"
            className="absolute -top-3.5 left-9 w-5 h-5 rounded-t-sm shadow-sm pointer-events-none"
            style={{
              background: 'linear-gradient(180deg, #d7974c 0%, #b47329 100%)',
            }}
          />

          {/* Spine groove & raised horizontal binding ribs */}
          <div className="journal-cover-spine-groove" aria-hidden="true" />
          {[16, 36, 56, 76, 88].map((pct) => (
            <span
              key={pct}
              aria-hidden="true"
              className="absolute left-0 w-[22px] h-[3px] pointer-events-none"
              style={{
                top: `${pct}%`,
                background:
                  'linear-gradient(180deg, rgba(255,255,255,0.22) 0%, rgba(0,0,0,0.34) 100%)',
              }}
            />
          ))}

          {/* Ornate inner double frame */}
          <div
            className="relative flex-1 m-4 ml-10 rounded-md border flex flex-col items-center justify-between px-6 py-6 text-center"
            style={{ borderColor: 'var(--cover-border)' }}
          >
            {/* Inner hairline border */}
            <div
              aria-hidden="true"
              className="absolute inset-1.5 rounded-[4px] border pointer-events-none"
              style={{ borderColor: 'var(--cover-border)', opacity: 0.48 }}
            />

            {/* 4 Corner flourishes */}
            <CornerFlourish className="absolute top-1 left-1" />
            <CornerFlourish className="absolute top-1 right-1 scale-x-[-1]" />
            <CornerFlourish className="absolute bottom-1 left-1 scale-y-[-1]" />
            <CornerFlourish className="absolute bottom-1 right-1 scale-x-[-1] scale-y-[-1]" />

            {/* Top emblem */}
            <div className="pt-2">
              <CoverEmblemOrnament
                emblem={cover.emblem}
                goldFoil={cover.goldFoil}
                embossed={cover.embossed}
              />
            </div>

            {/* Title & Subtitle block */}
            <div
              className={cn(
                'relative w-full px-3 py-2 transition-colors',
                editingCover &&
                  'border border-dashed border-[var(--cover-ink)]/70 rounded-sm'
              )}
            >
              {editingCover && (
                <>
                  <span className="absolute -top-1 -left-1 h-2 w-2 bg-[var(--cover-ink)]" aria-hidden="true" />
                  <span className="absolute -top-1 -right-1 h-2 w-2 bg-[var(--cover-ink)]" aria-hidden="true" />
                  <span className="absolute -bottom-1 -left-1 h-2 w-2 bg-[var(--cover-ink)]" aria-hidden="true" />
                  <span className="absolute -bottom-1 -right-1 h-2 w-2 bg-[var(--cover-ink)]" aria-hidden="true" />
                </>
              )}
              <h1
                className="text-2xl sm:text-3xl font-serif font-semibold tracking-tight leading-tight break-words"
                style={{ color: 'var(--cover-ink)' }}
              >
                {displayTitle}
              </h1>
              {displaySubtitle && (
                <p
                  className="mt-1.5 text-sm sm:text-base font-numeric tracking-widest"
                  style={{ color: 'var(--cover-ink-muted)' }}
                >
                  {displaySubtitle}
                </p>
              )}
            </div>

            {/* Inset cover photo window */}
            {cover.coverPhotoAttachmentId ? (
              <div className="journal-cover-photo-window w-[76%] aspect-[4/3] my-1">
                <img
                  src={api.attachments.url(cover.coverPhotoAttachmentId)}
                  alt={displayTitle}
                  className="w-full h-full object-cover rounded-[2px] block"
                />
              </div>
            ) : (
              <div
                aria-hidden="true"
                className="w-16 h-px my-2"
                style={{ backgroundColor: 'var(--cover-border)' }}
              />
            )}

            {/* Bottom trip & country stats */}
            <p
              className="text-xs sm:text-[13px] font-medium tracking-wide font-numeric tabular-nums pb-1"
              style={{ color: 'var(--cover-ink-muted)' }}
            >
              {t('atlas.journal.tripCount', { count: trips.length })}
              <span className="mx-2 opacity-60" aria-hidden="true">
                •
              </span>
              {t('atlas.journal.scratchedCount', { count: scratchedCount })}
            </p>
          </div>
        </div>
      </div>

      {/* Mobile bottom-sheet cover editor */}
      {editingCover && isMobile && (
        <aside
          aria-label={t('atlas.journal.cover.editorTitle')}
          data-testid="journal-cover-editor-mobile"
          className="journal-toolbox-surface w-full shrink-0 rounded-t-2xl border-b-0 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] max-h-[48dvh] overflow-y-auto overscroll-contain z-30 mt-2"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]">
              <Palette className="h-3.5 w-3.5 text-[var(--walk-ink)]" aria-hidden="true" />
              {t('atlas.journal.cover.editorTitle')}
            </span>
            <button
              type="button"
              aria-label={t('common.close')}
              onClick={onCloseEditor}
              className="h-7 w-7 rounded-full inline-flex items-center justify-center text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          {editorBody}
        </aside>
      )}

      {/* Cover Photo Picker Dialog across all user trips */}
      <Dialog
        open={photoDialogOpen}
        onOpenChange={setPhotoDialogOpen}
        title={t('atlas.journal.cover.photoDialogTitle')}
        size="lg"
      >
        {allTripPhotos.length === 0 ? (
          <p className="text-xs text-[var(--ink-muted)] py-6 text-center">
            {t('atlas.journal.cover.noPhotosAvailable')}
          </p>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 max-h-[55dvh] overflow-y-auto pr-1">
            {allTripPhotos.map((img) => {
              const selected = cover.coverPhotoAttachmentId === img.id;
              return (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => {
                    patchCover({ coverPhotoAttachmentId: img.id });
                    setPhotoDialogOpen(false);
                  }}
                  className={cn(
                    'group relative aspect-[4/3] rounded-lg overflow-hidden border-2 cursor-pointer transition-all',
                    selected
                      ? 'border-[var(--route-primary)] ring-2 ring-[var(--route-primary)]/30'
                      : 'border-[var(--border-subtle)] hover:border-[var(--journal-handle-brass)]'
                  )}
                >
                  <img
                    src={api.attachments.url(img.id)}
                    alt={img.label}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute inset-x-0 bottom-0 bg-black/55 text-white text-[10px] px-1.5 py-0.5 truncate">
                    {img.tripTitle}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </Dialog>
    </div>
  );
}
