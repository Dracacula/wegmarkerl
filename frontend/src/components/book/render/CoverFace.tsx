import { useTranslation } from 'react-i18next';
import { COVER_FACE, COVER_FOILS, COVER_STYLE } from '../config/frontMatter';
import { effectiveNameLine, type JournalBookDocument } from '../domain/bookDocument';
import { CoverEmblem } from './CoverEmblem';

interface CoverFaceProps {
  book: JournalBookDocument;
  displayName: string;
  /** Resolved URL of the cover photo; without it a photo front falls back to the label plate. */
  photoUrl?: string;
}

const CLAMP = (lines: number) =>
  ({ display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: lines, overflow: 'hidden', overflowWrap: 'anywhere' }) as const;

/** The outside of the front board: groove, ruled frame, emblem, title, name line and the photo window or label. */
export function CoverFace({ book, displayName, photoUrl }: CoverFaceProps) {
  const { t } = useTranslation();
  const { cover } = book;
  const foil = COVER_FOILS[cover.foil as keyof typeof COVER_FOILS] ?? COVER_FOILS.brass;
  const title = cover.title?.trim() || t('book.cover.defaultTitle');
  const nameLine = effectiveNameLine(book, displayName).trim();
  const front = cover.front === 'photo' && !photoUrl ? 'label' : cover.front;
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
        <h2
          data-testid="book-cover-title"
          className="w-full font-medium"
          style={{
            ...CLAMP(COVER_FACE.titleMaxLines),
            marginTop: COVER_FACE.titleGap,
            fontFamily: 'var(--font-serif)',
            fontSize: COVER_FACE.titleSize,
            lineHeight: 1.06,
            letterSpacing: '-0.012em',
            textWrap: 'balance',
            backgroundImage: foil.fill,
            backgroundSize: '100% 1.06em',
            WebkitBackgroundClip: 'text',
            backgroundClip: 'text',
            color: 'transparent',
            filter: foil.lift,
          }}
        >
          {title}
        </h2>
        {front !== 'label' && nameLine && (
          <span
            data-testid="book-cover-name"
            className="font-numeric w-full font-semibold"
            style={{ ...CLAMP(COVER_FACE.nameMaxLines), marginTop: COVER_FACE.nameGap, fontSize: COVER_FACE.nameSize, letterSpacing: '0.08em', color: foil.flat }}
          >
            {nameLine}
          </span>
        )}
        {front === 'photo' && photoUrl && (
          <div
            data-testid="book-cover-window"
            className="relative mt-auto shrink-0"
            style={{ width: COVER_FACE.windowW, aspectRatio: COVER_FACE.windowRatio, marginBottom: COVER_FACE.windowBottom, boxShadow: COVER_STYLE.windowShadow }}
          >
            <img src={photoUrl} alt={t('book.cover.photoAlt')} className="block h-full w-full object-cover" draggable={false} />
            <span aria-hidden="true" className="absolute inset-0" style={{ boxShadow: COVER_STYLE.windowInset }} />
          </div>
        )}
        {front === 'label' && (
          <div
            data-testid="book-cover-label"
            className="relative mt-auto flex shrink-0 items-center justify-center text-center text-[var(--book-ink)]"
            style={{
              width: COVER_FACE.windowW,
              aspectRatio: COVER_FACE.windowRatio,
              marginBottom: COVER_FACE.windowBottom,
              padding: COVER_FACE.labelPad,
              background: 'var(--book-grain), var(--book-paper)',
              boxShadow: COVER_STYLE.labelShadow,
              fontFamily: 'var(--font-hand)',
              fontSize: COVER_FACE.labelSize,
              lineHeight: 1.2,
            }}
          >
            <span style={CLAMP(COVER_FACE.labelMaxLines)}>{nameLine}</span>
          </div>
        )}
      </div>
    </div>
  );
}
