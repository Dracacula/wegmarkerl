import type { CSSProperties, ReactNode } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { COVER_FOILS, SAMPLES, coverLinenColor } from '../config/frontMatter';
import type { JournalBookCover } from '../domain/bookDocument';
import { COVER_OPTIONS } from '../domain/catalog';
import { CoverEmblem } from '../render/CoverEmblem';

export type SamplesPlacement = 'beside' | 'footer';

interface Props {
  cover: JournalBookCover;
  placement: SamplesPlacement;
  onPick(patch: Partial<JournalBookCover>): void;
  /** The photo window needs a photo: the book asks which. */
  onPickPhoto(): void;
}

const FOCUS = 'outline-offset-4 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]';
const CHOSEN: CSSProperties = { outline: '1.5px dashed var(--book-thread)', outlineOffset: 3 };
const LINEN_EDGE = 'polygon(0 4%,10% 0,20% 4%,30% 0,40% 4%,50% 0,60% 4%,70% 0,80% 4%,90% 0,100% 4%,100% 96%,90% 100%,80% 96%,70% 100%,60% 96%,50% 100%,40% 96%,30% 100%,20% 96%,10% 100%,0 96%)';
const BLIND_FOIL = 'var(--book-weave), var(--book-linen)';

function Group({ title, gap = 9, children }: { title: string; gap?: number; children: ReactNode }) {
  return (
    <div role="group" aria-label={title} className="flex shrink-0 flex-col gap-[9px]">
      <h5 className="m-0 self-start rounded-[2px] bg-[var(--book-kraft)] px-[9px] pt-[2px] pb-px text-sm font-bold leading-[1.3] text-[var(--book-ink)] shadow-[0_1px_2px_rgb(40_30_10/.28)] -rotate-[1.5deg]" style={{ fontFamily: 'var(--font-hand)' }}>
        {title}
      </h5>
      <div className="flex items-start" style={{ gap }}>
        {children}
      </div>
    </div>
  );
}

function Sample({ id, on, label, onClick, children, caption }: { id: string; on: boolean; label: string; onClick(): void; children: ReactNode; caption?: string }) {
  return (
    <button
      type="button"
      data-testid={id}
      aria-pressed={on}
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`flex flex-col items-center gap-[5px] border-0 bg-transparent p-0 text-[11px] font-semibold whitespace-nowrap ${on ? 'text-[var(--book-desk-ink)]' : 'text-[var(--book-desk-muted)]'} ${FOCUS}`}
    >
      {children}
      {caption}
    </button>
  );
}

/** Linen swatches, foil, emblem and front, laid beside the closed book (in the footer on phones): the cover's materials as things to pick. */
export function MaterialSamples({ cover, placement, onPick, onPickPhoto }: Props) {
  const { t } = useTranslation();
  const footer = placement === 'footer';
  return (
    <div
      data-testid="material-samples"
      data-placement={placement}
      className={footer ? 'flex items-start gap-6 overflow-x-auto px-5 pt-3 pb-3 [scrollbar-width:none]' : 'flex flex-col gap-[22px]'}
      style={footer ? { background: 'var(--book-grain), var(--book-tray)', boxShadow: '0 -1px 0 var(--book-desk-line)' } : undefined}
    >
      <Group title={t('book.cover.samples.linen')}>
        {COVER_OPTIONS.linens.map((linen) => {
          const on = cover.linen === linen;
          return (
            <Sample key={linen} id={`cover-linen-${linen}`} on={on} label={t(`book.cover.linen.${linen}`)} onClick={() => onPick({ linen })}>
              <span className="relative block" style={{ filter: 'drop-shadow(0 2px 2px rgb(40 30 10/.32))', transform: on ? 'translateY(-5px) rotate(-3deg)' : undefined }}>
                <i
                  className="block"
                  style={{
                    width: SAMPLES.linen.w,
                    height: SAMPLES.linen.h,
                    background: `var(--book-weave), linear-gradient(155deg, rgb(255 255 255/.1), transparent 50%, rgb(0 0 0/.18)), ${coverLinenColor(linen)}`,
                    clipPath: LINEN_EDGE,
                  }}
                />
                {on && <span aria-hidden="true" className="absolute left-1/2 rounded-full" style={{ top: 5, width: 11, height: 11, marginLeft: -5.5, background: 'var(--book-pin)', boxShadow: '1px 2px 2px rgb(30 20 0/.5)' }} />}
              </span>
            </Sample>
          );
        })}
      </Group>

      <Group title={t('book.cover.samples.foil')} gap={18}>
        {COVER_OPTIONS.foils.map((foil) => {
          const on = cover.foil === foil;
          const spec = COVER_FOILS[foil as keyof typeof COVER_FOILS];
          return (
            <Sample key={foil} id={`cover-foil-${foil}`} on={on} label={t(`book.cover.foil.${foil}`)} caption={t(`book.cover.foil.${foil}`)} onClick={() => onPick({ foil })}>
              <i
                className="block rounded-full"
                style={{
                  width: SAMPLES.foil,
                  height: SAMPLES.foil,
                  background: foil === 'blind' ? BLIND_FOIL : spec.fill,
                  boxShadow: foil === 'blind' ? 'inset 0 2px 3px rgb(0 0 0/.55), 0 1px 0 rgb(255 255 255/.25)' : 'inset 0 1px 0 rgb(255 255 255/.5), 0 0 0 1px rgb(0 0 0/.25), 0 2px 3px rgb(30 20 0/.3)',
                  ...(on ? CHOSEN : {}),
                }}
              />
            </Sample>
          );
        })}
      </Group>

      <Group title={t('book.cover.samples.emblem')}>
        {COVER_OPTIONS.emblems.map((emblem) => {
          const on = cover.emblem === emblem;
          const none = emblem === 'none';
          return (
            <Sample key={emblem} id={`cover-emblem-${emblem}`} on={on} label={t(`book.cover.emblem.${emblem}`)} onClick={() => onPick({ emblem })}>
              <span
                className="grid place-items-center rounded-full"
                style={{
                  width: SAMPLES.die,
                  height: SAMPLES.die,
                  background: none ? 'none' : 'var(--book-pin)',
                  color: none ? 'var(--book-desk-muted)' : '#35260A',
                  boxShadow: none ? 'inset 0 0 0 1.5px var(--book-pencil)' : 'inset 0 1px 0 rgb(255 255 255/.45), 0 0 0 1px #7A5514, 0 2px 3px rgb(30 20 0/.35)',
                  ...(on ? CHOSEN : {}),
                }}
              >
                {none ? <X aria-hidden="true" width={16} height={16} /> : <CoverEmblem name={emblem} size={24} />}
              </span>
            </Sample>
          );
        })}
      </Group>

      <Group title={t('book.cover.samples.front')} gap={22}>
        {COVER_OPTIONS.fronts.map((front) => {
          const on = cover.front === front;
          return (
            <Sample key={front} id={`cover-front-${front}`} on={on} label={t(`book.cover.front.${front}`)} caption={t(`book.cover.front.${front}`)} onClick={() => (front === 'photo' && (on || !cover.photoAttachmentId) ? onPickPhoto() : onPick({ front }))}>
              <span
                className="relative block"
                style={{ width: SAMPLES.front.w, height: SAMPLES.front.h, borderRadius: '1px 3px 3px 1px', background: 'var(--book-weave), var(--book-linen)', boxShadow: '0 0 0 1px var(--book-linen-edge), 0 2px 3px rgb(30 20 0/.3)', ...(on ? CHOSEN : {}) }}
              >
                <i className="absolute" style={{ left: '24%', right: '18%', top: '22%', height: 3, background: 'var(--book-foil-flat)' }} />
                {front === 'photo' && <i className="absolute" style={{ left: '24%', right: '18%', bottom: '16%', height: '28%', background: '#8FBBD3', boxShadow: 'inset 0 1px 2px rgb(0 0 0/.5)' }} />}
                {front === 'label' && <i className="absolute" style={{ left: '24%', right: '18%', bottom: '18%', height: '22%', background: 'var(--book-paper)', boxShadow: '0 0 0 1px var(--book-foil-flat)' }} />}
              </span>
            </Sample>
          );
        })}
      </Group>
    </div>
  );
}
