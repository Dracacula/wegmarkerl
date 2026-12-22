import { ImagePlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { COVER_FACE, COVER_FOILS, COVER_STYLE, type CoverTab } from '../config/frontMatter';
import { effectiveNameLine, type JournalBookDocument } from '../domain/bookDocument';
import { DESCENDER_ROOM } from '../config/pageType';
import { BOOK_LIMITS } from '../config/stage';
import { fitImageStyle } from '../domain/photoFit';
import type { BookEdits } from '../state/editingApi';
import { EditableText } from '../controls/EditableText';
import { CoverEmblem } from './CoverEmblem';

interface CoverFaceProps {
  book: JournalBookDocument;
  displayName: string;
  /** Resolved URL of the cover photo; without it a photo front keeps its title and name line and only the window is left out; designing shows the empty window. */
  photoUrl?: string;
  /** Present while designing: the title and the name line take typing. */
  edits?: BookEdits;
  /** Pressing the label or the photo window while designing: the toolbox shows that tab. */
  onTab?(tab: CoverTab): void;
}

const CLAMP = (lines: number) =>
  ({ display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: lines, overflow: 'hidden', overflowWrap: 'anywhere' }) as const;

const TITLE_STYLE = {
  ...CLAMP(COVER_FACE.titleMaxLines),
  ...DESCENDER_ROOM,
  marginTop: COVER_FACE.titleGap,
  fontFamily: 'var(--font-serif)',
  fontSize: COVER_FACE.titleSize,
  lineHeight: 1.06,
  letterSpacing: '-0.012em',
  textWrap: 'balance',
  backgroundSize: '100% 1.06em',
  WebkitBackgroundClip: 'text',
  backgroundClip: 'text',
  color: 'transparent',
} as const;

/** Selected foil lettering keeps its colour on a soft light patch instead of the system blue. */
const FOIL_SELECTION = 'selection:bg-white/25 selection:[-webkit-text-fill-color:var(--book-foil-flat)]';
const NAME_STYLE = { ...CLAMP(COVER_FACE.nameMaxLines), fontSize: COVER_FACE.nameSize, letterSpacing: '0.08em' } as const;

/** The outside of the front board: groove, ruled frame, emblem, title, name line and the photo window or label. */
export function CoverFace({ book, displayName, photoUrl, edits, onTab }: CoverFaceProps) {
  const { t } = useTranslation();
  const { cover } = book;
  const foil = COVER_FOILS[cover.foil as keyof typeof COVER_FOILS] ?? COVER_FOILS.brass;
  const title = cover.title?.trim() || t('book.cover.defaultTitle');
  const nameLine = effectiveNameLine(book, displayName).trim();
  // Reading never shows an empty plate: without a name the label is just the plain board.
  const front = cover.front === 'label' && !edits && !nameLine ? 'plain' : cover.front;
  const { inset } = COVER_FACE;

  return (
    <div data-testid="book-cover-face" data-front={front} data-linen={cover.linen} data-foil={cover.foil} className="absolute inset-0">
      <span
        aria-hidden="true"
        className="absolute"
        style={{ left: COVER_FACE.spineGrooveLeft, top: 0, bottom: 0, width: COVER_FACE.spineGrooveW, background: COVER_STYLE.groove }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute"
        style={{ top: inset.top, right: inset.right, bottom: inset.bottom, left: inset.left, border: COVER_STYLE.rule, borderRadius: 2, boxShadow: COVER_STYLE.ruleShadow }}
      />
      <div
        className="absolute flex flex-col items-center text-center"
        style={{ top: inset.top, right: inset.right, bottom: inset.bottom, left: inset.left, padding: `${COVER_FACE.padTop}px ${COVER_FACE.padSide}px 0` }}
      >
        {cover.emblem !== 'none' && (
          <span className="shrink-0" style={{ color: foil.flat, filter: foil.lift }}>
            <CoverEmblem name={cover.emblem} size={COVER_FACE.emblemSize} />
          </span>
        )}
        {edits ? (
          <EditableText
            as="h2"
            testId="book-cover-title"
            label={t('book.cover.titleLabel')}
            value={cover.title ?? ''}
            fallback={t('book.cover.defaultTitle')}
            max={BOOK_LIMITS.textChars}
            className={`w-full font-medium ${FOIL_SELECTION}`}
            style={{ ...TITLE_STYLE, caretColor: foil.flat, backgroundImage: foil.fill, filter: foil.lift }}
            onChange={edits.cover.setTitle}
            {...edits.field}
          />
        ) : (
          <h2 data-testid="book-cover-title" className="w-full font-medium" style={{ ...TITLE_STYLE, backgroundImage: foil.fill, filter: foil.lift }}>
            {title}
          </h2>
        )}
        {front !== 'label' && (edits || nameLine) && (
          <div className="w-full" style={{ marginTop: COVER_FACE.nameGap }}>
            {edits ? (
              <EditableText
                testId="book-cover-name"
                label={t('book.cover.nameLabel')}
                value={cover.nameLine ?? ''}
                fallback={displayName}
                max={BOOK_LIMITS.textChars}
                className={`font-numeric font-semibold ${FOIL_SELECTION}`}
                style={{ ...NAME_STYLE, color: foil.flat, caretColor: foil.flat }}
                onChange={edits.cover.setNameLine}
                {...edits.field}
              />
            ) : (
              <span data-testid="book-cover-name" className="font-numeric block font-semibold" style={{ ...NAME_STYLE, color: foil.flat }}>
                {nameLine}
              </span>
            )}
          </div>
        )}
        {front === 'photo' && (photoUrl || edits) && (
          <div
            data-testid="book-cover-window"
            data-empty={photoUrl ? undefined : 'true'}
            onClick={() => onTab?.('photo')}
            className="relative mt-auto shrink-0"
            style={{ width: COVER_FACE.windowW, aspectRatio: COVER_FACE.windowRatio, marginBottom: COVER_FACE.windowBottom, boxShadow: COVER_STYLE.windowShadow }}
          >
            {photoUrl ? (
              <span className="absolute inset-0 overflow-hidden">
                <img src={photoUrl} alt={t('book.cover.photoAlt')} className="block h-full w-full object-cover" style={fitImageStyle(cover.photoFit)} draggable={false} />
              </span>
            ) : (
              <button
                type="button"
                aria-label={t('book.cover.pickPhoto')}
                onClick={edits?.cover.pickPhoto}
                data-no-book-swipe="true"
                className="flex h-full w-full cursor-pointer items-center justify-center border-0 p-0"
                style={{ background: COVER_STYLE.windowEmpty, color: foil.flat, filter: foil.lift }}
              >
                <ImagePlus aria-hidden="true" width={COVER_FACE.windowIcon} height={COVER_FACE.windowIcon} strokeWidth={1.5} />
              </button>
            )}
            <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ boxShadow: COVER_STYLE.windowInset }} />
          </div>
        )}
        {front === 'label' && (
          <div
            data-testid="book-cover-label"
            onClick={() => onTab?.('label')}
            className="relative mt-auto flex shrink-0 items-center justify-center text-center text-[var(--book-ink)]"
            style={{
              width: COVER_FACE.windowW,
              aspectRatio: COVER_FACE.windowRatio,
              marginBottom: COVER_FACE.windowBottom,
              padding: COVER_FACE.labelPad,
              background: 'var(--book-grain), var(--book-paper)',
              boxShadow: COVER_STYLE.windowShadow,
              fontFamily: 'var(--font-hand)',
              fontSize: COVER_FACE.labelSize,
              lineHeight: 1.2,
            }}
          >
            {edits ? (
              <EditableText
                testId="book-cover-name"
                label={t('book.cover.nameLabel')}
                value={cover.nameLine ?? ''}
                fallback={displayName}
                max={BOOK_LIMITS.textChars}
                style={CLAMP(COVER_FACE.labelMaxLines)}
                onChange={edits.cover.setNameLine}
                {...edits.field}
              />
            ) : (
              <span style={CLAMP(COVER_FACE.labelMaxLines)}>{nameLine}</span>
            )}
            <span aria-hidden="true" data-testid="book-cover-label-inset" className="pointer-events-none absolute inset-0" style={{ boxShadow: COVER_STYLE.labelInset }} />
          </div>
        )}
      </div>
    </div>
  );
}
