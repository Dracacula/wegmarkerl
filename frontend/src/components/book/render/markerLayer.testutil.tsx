import { vi } from 'vitest';
import type { ComponentProps } from 'react';
import type { JournalMarker } from '../domain/bookMarkers';
import type { BookLeaf } from '../domain/bookSequence';
import { placeMarkers } from '../domain/markerLooks';
import { MarkerLayer } from './MarkerLayer';

type Props = Omit<ComponentProps<typeof MarkerLayer>, 'placed'>;

/** The layer over the closed cover, unless told otherwise. */
export function TestMarkerLayer({ markers, sequence = [{ key: 'cover', kind: 'cover' } as BookLeaf], pageIdOf = (leaf) => leaf.key, today, ...props }: { markers: readonly JournalMarker[]; sequence?: BookLeaf[]; pageIdOf?(leaf: BookLeaf): string | undefined; today?: Parameters<typeof placeMarkers>[3] } & Partial<Props>) {
  return (
    <MarkerLayer
      placed={placeMarkers(markers, sequence, pageIdOf, today)}
      openIndex={0}
      mode="spread"
      leaves={{ right: { key: 'cover' } }}
      leftVoid={false}
      turn={null}
      interactive
      labelOf={(entry) => `open ${entry.leafKey}`}
      onOpen={vi.fn()}
      {...props}
    />
  );
}
