import { useTranslation } from 'react-i18next';
import { ENDPAPER } from '../config/frontMatter';
import { effectiveBookplateName, type JournalBookDocument } from '../domain/bookDocument';
import { CoverEmblem } from './CoverEmblem';

const DOTS = `radial-gradient(circle, var(--book-ep-dot) 0 1.6px, transparent 2.1px)`;
const ENDPAPER_BG = `${DOTS} 0 0/${ENDPAPER.grid}px ${ENDPAPER.grid}px, ${DOTS} ${ENDPAPER.grid / 2}px ${ENDPAPER.grid / 2}px/${ENDPAPER.grid}px ${ENDPAPER.grid}px, var(--book-ep-bg)`;
const PLATE = ENDPAPER.plate;

/** The patterned endpaper with the bookplate; the plate follows the cover's name line until it is overwritten. */
export function InsideCover({ book, displayName }: { book: JournalBookDocument; displayName: string }) {
  const { t } = useTranslation();
  const name = effectiveBookplateName(book, displayName).trim();
  return (
    <div data-testid="book-endpaper" className="absolute inset-0" style={{ background: ENDPAPER_BG }}>
      <div
        data-testid="book-bookplate"
        className="absolute text-center"
        style={{
          left: PLATE.left,
          top: PLATE.top,
          width: PLATE.width,
          padding: `${PLATE.padTop}px ${PLATE.padSide}px ${PLATE.padBottom}px`,
          background: 'var(--book-grain), var(--book-paper)',
          boxShadow: '0 0 0 1px var(--book-brass), 0 0 0 4px var(--book-paper), 0 0 0 5px var(--book-brass), var(--book-shadow-photo)',
          transform: `rotate(${PLATE.rotationDeg}deg)`,
        }}
      >
        <span className="mx-auto mb-2 block text-[var(--book-green-ink)]" style={{ width: PLATE.emblem }}>
          <CoverEmblem name="compass" size={PLATE.emblem} />
        </span>
        <span className="font-numeric block font-semibold text-[var(--book-ink-3)]" style={{ fontSize: PLATE.captionSize, letterSpacing: '0.08em' }}>
          {t('book.bookplate.belongsTo')}
        </span>
        {name && (
          <b
            data-testid="book-bookplate-name"
            className="mt-1 block font-normal text-[var(--book-ink)]"
            style={{
              fontFamily: 'var(--font-hand)',
              fontSize: PLATE.nameSize,
              lineHeight: 1.2,
              display: '-webkit-box',
              WebkitBoxOrient: 'vertical',
              WebkitLineClamp: PLATE.nameMaxLines,
              overflow: 'hidden',
              overflowWrap: 'anywhere',
            }}
          >
            {name}
          </b>
        )}
      </div>
    </div>
  );
}
