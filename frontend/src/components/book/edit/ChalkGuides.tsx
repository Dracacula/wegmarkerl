import { useSyncExternalStore, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { DESIGN } from '../config/design';
import type { Guide } from '../domain/snapGuides';
import type { GuideStore } from './guideStore';

const LABEL_KEY: Record<Guide['kind'], string> = {
  margin: 'book.design.guide.margin',
  center: 'book.design.guide.center',
  'item-edge': 'book.design.guide.line',
  'item-center': 'book.design.guide.line',
};

const CAP: CSSProperties = {
  content: '""',
  position: 'absolute',
  width: DESIGN.chalk.capPx,
  height: DESIGN.chalk.capPx,
  borderRadius: '50%',
  background: 'var(--book-pin)',
};

function Cap({ style }: { style: CSSProperties }) {
  return <i aria-hidden="true" style={{ ...CAP, ...style }} />;
}

export function ChalkGuides({ pageId, store }: { pageId: string; store: GuideStore }) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  if (state.pageId !== pageId) return null;
  const half = -DESIGN.chalk.capPx / 2;
  const inset = DESIGN.chalk.capInsetPx;
  return (
    <>
      {state.hits.map((guide) => {
        const vertical = guide.axis === 'x';
        const line: CSSProperties = {
          position: 'absolute',
          zIndex: 5,
          pointerEvents: 'none',
          background: 'var(--book-chalk)',
          boxShadow: '0 0 3px color-mix(in oklab, var(--book-chalk) 55%, transparent)',
          ...(vertical
            ? { left: `${guide.at}%`, top: 0, bottom: 0, width: DESIGN.chalk.strokePx }
            : { top: `${guide.at}%`, left: 0, right: 0, height: DESIGN.chalk.strokePx }),
        };
        return (
          <div key={`${guide.axis}-${guide.at}`} data-testid="chalk-guide" data-guide-kind={guide.kind} style={line}>
            <Cap style={vertical ? { left: half, top: inset } : { top: half, left: inset }} />
            <Cap style={vertical ? { left: half, bottom: inset } : { top: half, right: inset }} />
            <em
              className="absolute whitespace-nowrap rounded-[2px] px-[7px] pb-[3px] pt-1 text-[13px] font-bold not-italic leading-none"
              style={{
                fontFamily: 'var(--font-hand)',
                color: 'var(--book-danger-ink)',
                background: 'var(--book-grain), var(--book-pop)',
                boxShadow: '0 0 0 1px var(--book-chalk), 0 1px 2px rgb(30 20 0/.25)',
                transform: 'rotate(-1.5deg)',
                ...(vertical ? { top: 16, left: 7 } : { left: 10, top: 8 }),
              }}
            >
              {t(LABEL_KEY[guide.kind])}
            </em>
          </div>
        );
      })}
    </>
  );
}
