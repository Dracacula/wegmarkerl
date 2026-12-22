import { useState, type ReactNode } from 'react';
import { Crop, ImagePlus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { COVER_TINT } from '../config/elementTint';
import { COVER_FOILS, COVER_STYLE, COVER_TABS, COVER_TOOLBOX, coverLinenColor, type CoverTab } from '../config/frontMatter';
import { FOCUS } from '../config/shell';
import { BOOK_LIMITS } from '../config/stage';
import { TRAY } from '../config/tray';
import type { JournalBookCover } from '../domain/bookDocument';
import { COVER_OPTIONS } from '../domain/catalog';
import { fitImageStyle } from '../domain/photoFit';
import { CoverEmblem } from '../render/CoverEmblem';
import { EditableText } from '../controls/EditableText';
import { ActionControl, ChipControl, CONTROL_RING, ControlGroup, OptionRow, SwatchControl } from './TrayControls';
import { COVER_TAB_ICONS } from './trayIcons';
import { TrayFrame, type TrayTab, type TrayVariant } from './TrayFrame';
import type { BookEdits } from '../state/editingApi';

/** Asks the toolbox for a tab: each request counts up, so asking for the tab already shown still counts. */
export interface CoverTabRequest {
  tab: CoverTab;
  seq: number;
}

interface Props {
  cover: JournalBookCover;
  displayName: string;
  /** Resolved URL of the cover photo, when there is one. */
  photoUrl?: string;
  edits: BookEdits;
  variant: TrayVariant;
  request: CoverTabRequest;
}

const BLIND_FOIL = 'var(--book-weave), var(--book-linen)';
const TINT = COVER_TINT;

const TABS: readonly TrayTab[] = COVER_TABS.map((id) => {
  const Icon = COVER_TAB_ICONS[id];
  return { id, label: id, icon: <Icon aria-hidden="true" width={15} height={15} /> };
});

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

/** The cover's materials, label and photo in the toolbox's place: every pick is a book edit and one undo step. */
export function CoverToolbox({ cover, displayName, photoUrl, edits, variant, request }: Props) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<CoverTab>(COVER_TABS[0]);
  const [seenRequest, setSeenRequest] = useState(request.seq);
  if (seenRequest !== request.seq) {
    setSeenRequest(request.seq);
    setTab(request.tab);
  }

  const tabs = TABS.map((entry) => ({ ...entry, label: t(`book.cover.toolbox.tab.${entry.id}`) }));
  const choose = (patch: Partial<JournalBookCover>) => {
    if ((Object.keys(patch) as (keyof JournalBookCover)[]).every((key) => cover[key] === patch[key])) return;
    edits.cover.set(patch);
  };

  const control = (id: string, label: string, on: boolean, touch: boolean, onPick: () => void) => ({ testId: id, label, on, tint: TINT, touch, onPick });
  const row = (wrap: boolean) => `flex gap-1.5 ${wrap ? 'flex-wrap' : ''}`;

  const material = (touch: boolean, wrap: boolean): ReactNode => (
    <>
      <ControlGroup title={t('book.cover.toolbox.linen')} wrap={wrap} className={`flex ${wrap ? 'flex-wrap' : ''}`}>
        {COVER_OPTIONS.linens.map((linen) => (
          <SwatchControl key={linen} color={coverLinenColor(linen)} {...control(`cover-linen-${linen}`, t(`book.cover.linen.${linen}`), cover.linen === linen, touch, () => choose({ linen }))} />
        ))}
      </ControlGroup>
      <ControlGroup title={t('book.cover.toolbox.foil')} wrap={wrap} className={row(wrap)}>
        {COVER_OPTIONS.foils.map((foil) => (
          <ChipControl key={foil} {...control(`cover-foil-${foil}`, t(`book.cover.foil.${foil}`), cover.foil === foil, touch, () => choose({ foil }))}>
            <FoilDisc foil={foil} />
            {t(`book.cover.foil.${foil}`)}
          </ChipControl>
        ))}
      </ControlGroup>
      <ControlGroup title={t('book.cover.toolbox.emblem')} wrap={wrap} className={row(wrap)}>
        {COVER_OPTIONS.emblems.map((emblem) => (
          <ChipControl key={emblem} {...control(`cover-emblem-${emblem}`, t(`book.cover.emblem.${emblem}`), cover.emblem === emblem, touch, () => choose({ emblem }))}>
            <EmblemDie emblem={emblem} />
            {t(`book.cover.emblem.${emblem}`)}
          </ChipControl>
        ))}
      </ControlGroup>
    </>
  );

  const noneChip = (touch: boolean) => (
    <ChipControl {...control('cover-shape-plain', t('book.cover.toolbox.none'), cover.front === 'plain', touch, () => choose({ front: 'plain' }))} />
  );

  const label = (touch: boolean, wrap: boolean): ReactNode => (
    <>
      <ControlGroup title={t('book.cover.toolbox.text')} wrap={wrap} className="flex">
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
      <ControlGroup title={t('book.cover.toolbox.shape')} wrap={wrap} className={row(wrap)}>
        <ChipControl {...control('cover-shape-label', t('book.cover.toolbox.plate'), cover.front === 'label', touch, () => choose({ front: 'label' }))} />
        {noneChip(touch)}
      </ControlGroup>
    </>
  );

  const photoPanel = (touch: boolean, wrap: boolean) => {
    const on = cover.front === 'photo';
    return (
      <>
        <ControlGroup title={t('book.cover.toolbox.photoTile')} wrap={wrap} className={row(wrap)}>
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
        <ControlGroup title={t('book.cover.toolbox.shape')} wrap={wrap} className="flex">
          {noneChip(touch)}
        </ControlGroup>
      </>
    );
  };

  return (
    <TrayFrame variant={variant} tabs={tabs} active={tab} onSelect={(id) => setTab(id as CoverTab)} label={t('book.tray.label')}>
      {({ touch, wrap }) => {
        const panel = tab === 'material' ? material(touch, wrap) : tab === 'label' ? label(touch, wrap) : photoPanel(touch, wrap);
        return !touch && !wrap ? <OptionRow>{panel}</OptionRow> : panel;
      }}
    </TrayFrame>
  );
}
