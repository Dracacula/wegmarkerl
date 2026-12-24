import { Crop, ImagePlus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { COVER_TINT } from '../config/elementTint';
import { COVER_FOILS, COVER_STYLE, COVER_TOOLBOX, coverLinenColor } from '../config/frontMatter';
import { FOCUS } from '../config/shell';
import { BOOK_LIMITS } from '../config/stage';
import { TRAY } from '../config/tray';
import type { JournalBookCover } from '../domain/bookDocument';
import { COVER_OPTIONS } from '../domain/catalog';
import { fitImageStyle } from '../domain/photoFit';
import { CoverEmblem } from '../render/CoverEmblem';
import { EditableText } from '../controls/EditableText';
import { ActionControl, ChipControl, CONTROL_RING, ControlGroup, SwatchControl } from './TrayControls';
import type { TrayPanelContext } from './TrayFrame';
import type { BookEdits } from '../state/editingApi';

const BLIND_FOIL = 'var(--book-weave), var(--book-linen)';
const TINT = COVER_TINT;

function FoilDisc({ foil }: { foil: string }) {
  const blind = foil === 'blind';
  const spec = COVER_FOILS[foil as keyof typeof COVER_FOILS];
  return (
    <i
      aria-hidden="true"
      className="block flex-none rounded-full"
      style={{
        width: COVER_TOOLBOX.foilDotPx,
        height: COVER_TOOLBOX.foilDotPx,
        background: blind ? BLIND_FOIL : spec.fill,
        boxShadow: blind ? 'inset 0 1px 2px rgb(0 0 0/.55)' : 'inset 0 1px 0 rgb(255 255 255/.5), 0 0 0 1px rgb(0 0 0/.25)',
      }}
    />
  );
}

function EmblemDie({ emblem }: { emblem: string }) {
  const none = emblem === 'none';
  return (
    <span
      aria-hidden="true"
      className="grid flex-none place-items-center rounded-full"
      style={{
        width: COVER_TOOLBOX.dieDotPx,
        height: COVER_TOOLBOX.dieDotPx,
        background: none ? 'none' : 'var(--book-pin)',
        color: none ? 'var(--book-ink-3)' : 'var(--book-on-brass)',
        boxShadow: none ? 'inset 0 0 0 1.5px var(--book-pencil)' : 'inset 0 1px 0 rgb(255 255 255/.45), 0 0 0 1px var(--book-foil-frame)',
      }}
    >
      {none ? <X width={COVER_TOOLBOX.emblemPx - 2} height={COVER_TOOLBOX.emblemPx - 2} /> : <CoverEmblem name={emblem} size={COVER_TOOLBOX.emblemPx} />}
    </span>
  );
}

const control = (id: string, label: string, on: boolean, touch: boolean, onPick: () => void) => ({ testId: id, label, on, tint: TINT, touch, onPick });

interface PanelProps extends TrayPanelContext {
  cover: JournalBookCover;
  choose(patch: Partial<JournalBookCover>): void;
}

export function CoverMaterialPanel({ cover, choose, touch, wrap }: PanelProps) {
  const { t } = useTranslation();
  return (
    <>
      <ControlGroup title={t('book.cover.toolbox.linen')} wrap={wrap} layout="swatches">
        {COVER_OPTIONS.linens.map((linen) => (
          <SwatchControl key={linen} color={coverLinenColor(linen)} {...control(`cover-linen-${linen}`, t(`book.cover.linen.${linen}`), cover.linen === linen, touch, () => choose({ linen }))} />
        ))}
      </ControlGroup>
      <ControlGroup title={t('book.cover.toolbox.foil')} wrap={wrap} layout="chips">
        {COVER_OPTIONS.foils.map((foil) => (
          <ChipControl key={foil} {...control(`cover-foil-${foil}`, t(`book.cover.foil.${foil}`), cover.foil === foil, touch, () => choose({ foil }))}>
            <FoilDisc foil={foil} />
            {t(`book.cover.foil.${foil}`)}
          </ChipControl>
        ))}
      </ControlGroup>
      <ControlGroup title={t('book.cover.toolbox.emblem')} wrap={wrap} layout="chips">
        {COVER_OPTIONS.emblems.map((emblem) => (
          <ChipControl key={emblem} {...control(`cover-emblem-${emblem}`, t(`book.cover.emblem.${emblem}`), cover.emblem === emblem, touch, () => choose({ emblem }))}>
            <EmblemDie emblem={emblem} />
            {t(`book.cover.emblem.${emblem}`)}
          </ChipControl>
        ))}
      </ControlGroup>
    </>
  );
}

function NoneChip({ cover, choose, touch }: Omit<PanelProps, 'wrap'>) {
  const { t } = useTranslation();
  return <ChipControl {...control('cover-shape-plain', t('book.cover.toolbox.none'), cover.front === 'plain', touch, () => choose({ front: 'plain' }))} />;
}

export function CoverLabelPanel({ cover, choose, touch, wrap, displayName, edits }: PanelProps & { displayName: string; edits: BookEdits }) {
  const { t } = useTranslation();
  return (
    <>
      <ControlGroup title={t('book.cover.toolbox.text')} wrap={wrap}>
        <div
          className={`flex items-center rounded-md px-2.5 ${wrap ? 'max-w-full' : ''}`}
          style={{ width: COVER_TOOLBOX.nameFieldPx, minHeight: touch ? TRAY.option.touchPx : 30, background: 'var(--book-pop)', boxShadow: `inset 0 1px 2px rgb(0 0 0/.12), ${CONTROL_RING}`, color: 'var(--book-ink)' }}
        >
          <EditableText
            testId="cover-name-input"
            label={t('book.cover.nameLabel')}
            value={cover.nameLine ?? ''}
            fallback={displayName}
            max={BOOK_LIMITS.textChars}
            className="block overflow-hidden whitespace-nowrap text-[13px]"
            style={{ fontFamily: 'var(--font-sans)' }}
            onChange={edits.cover.setNameLine}
            {...edits.field}
          />
        </div>
      </ControlGroup>
      <ControlGroup title={t('book.cover.toolbox.shape')} wrap={wrap} layout="chips">
        <ChipControl {...control('cover-shape-label', t('book.cover.toolbox.plate'), cover.front === 'label', touch, () => choose({ front: 'label' }))} />
        <NoneChip cover={cover} choose={choose} touch={touch} />
      </ControlGroup>
    </>
  );
}

export function CoverPhotoPanel({ cover, choose, touch, wrap, photoUrl, edits }: PanelProps & { photoUrl?: string; edits: BookEdits }) {
  const { t } = useTranslation();
  const on = cover.front === 'photo';
  return (
    <>
      <ControlGroup title={t('book.cover.toolbox.photoTile')} wrap={wrap} layout="chips">
        <button
          type="button"
          data-testid="cover-photo-tile"
          aria-pressed={on}
          aria-label={photoUrl ? t('book.cover.toolbox.photoTile') : t('book.cover.pickPhoto')}
          title={photoUrl ? t('book.cover.toolbox.photoTile') : t('book.cover.pickPhoto')}
          onClick={() => (photoUrl ? choose({ front: 'photo' }) : edits.cover.pickPhoto())}
          className={`relative grid flex-none place-items-center overflow-hidden rounded-md border-0 p-0 ${FOCUS}`}
          style={{
            width: COVER_TOOLBOX.photoTile.w,
            height: COVER_TOOLBOX.photoTile.h,
            background: COVER_TOOLBOX.photoTile.empty,
            color: 'var(--book-foil-flat)',
            boxShadow: on ? `0 0 0 2px var(--book-tray), 0 0 0 3.5px ${TINT.accent}` : CONTROL_RING,
          }}
        >
          {photoUrl ? (
            <span className="absolute inset-0 overflow-hidden rounded-[inherit]">
              <img src={photoUrl} alt="" className="block h-full w-full object-cover" style={fitImageStyle(cover.photoFit)} draggable={false} />
            </span>
          ) : (
            <ImagePlus aria-hidden="true" width={22} height={22} strokeWidth={1.5} />
          )}
          <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ boxShadow: COVER_STYLE.windowInset }} />
        </button>
        <ChipControl {...control('cover-photo-replace', t('book.cover.toolbox.replace'), false, touch, () => edits.cover.pickPhoto())} />
        {photoUrl && (
          <ActionControl testId="cover-photo-fit" label={t('book.photoFit.title')} touch={touch} onPick={edits.cover.fitPhoto}>
            <Crop aria-hidden="true" width={14} height={14} />
            {t('book.cover.toolbox.fit')}
          </ActionControl>
        )}
      </ControlGroup>
      <ControlGroup title={t('book.cover.toolbox.shape')} wrap={wrap}>
        <NoneChip cover={cover} choose={choose} touch={touch} />
      </ControlGroup>
    </>
  );
}
