import { useTranslation } from 'react-i18next';
import { MARKER_GLYPH, MARKER_KIND_ORDER } from '../config/markerKinds';
import { MARKER_CATALOG } from '../domain/catalog';
import type { JournalMarkerKind } from '../domain/bookMarkers';
import { ControlGroup, OptionRow } from './TrayControls';
import type { TrayPanelContext } from './TrayFrame';
import { TrayTile } from './TrayTile';

export const MARKERS_TAB_TILES = MARKER_KIND_ORDER;

interface Props extends TrayPanelContext {
  /** The book is at its marker limit. */
  full: boolean;
  /** A page on screen can take a marker of this kind. */
  canAdd(kind: JournalMarkerKind): boolean;
  onAdd(kind: JournalMarkerKind): void;
}

function Glyph({ kind }: { kind: JournalMarkerKind }) {
  const size = MARKER_GLYPH[kind];
  const shape =
    kind === 'ribbon'
      ? { background: 'var(--book-ribbon)', clipPath: 'polygon(0 0, 100% 0, 100% 100%, 50% 82%, 0 100%)' }
      : kind === 'tab'
        ? { background: 'var(--book-tab-navy)', borderRadius: '0 5px 5px 0' }
        : { background: 'var(--book-sticky-butter)', transform: `rotate(${MARKER_GLYPH.sticky.tilt}deg)`, boxShadow: '0 1px 2px rgb(40 30 10/.35)' };
  return <span aria-hidden="true" style={{ display: 'block', width: size.w, height: size.h, ...shape }} />;
}

/** The toolbox's Markers tab: three kinds to tap in or drag onto a page. */
export function MarkersTab({ touch, wrap, full, canAdd, onAdd }: Props) {
  const { t } = useTranslation();
  const reason = full ? t('book.markers.tray.full', { max: MARKER_CATALOG.max }) : undefined;
  const tiles = MARKER_KIND_ORDER.map((kind) => (
    <TrayTile
      key={kind}
      testId={`marker-tile-${kind}`}
      label={t(`book.markers.name.${kind}`)}
      icon={<Glyph kind={kind} />}
      disabled={full || !canAdd(kind)}
      reason={reason}
      touchAction={wrap ? 'pan-y' : 'pan-x'}
      drag={{ 'data-marker-tile': kind }}
      onPick={() => onAdd(kind)}
    />
  ));
  const group = (
    <ControlGroup title={t('book.markers.tray.group')} wrap={wrap} className={`flex gap-2 ${wrap || !touch ? 'flex-wrap' : ''}`}>
      {tiles}
    </ControlGroup>
  );
  return !touch && !wrap ? <OptionRow>{group}</OptionRow> : group;
}
