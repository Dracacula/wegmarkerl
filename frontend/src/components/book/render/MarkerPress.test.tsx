import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { BookMode } from '../domain/stageScale';
import type { MarkerLook } from '../domain/markerLooks';
import { MarkerPress } from './MarkerPress';

const look = { marker: { id: 'm', kind: 'tab', anchor: {}, edge: 'right', offset: 40 }, side: 'right', open: false, mirrored: false, sides: ['right'] } as MarkerLook;
const press = (mode: BookMode) => {
  const view = render(<MarkerPress look={look} neighbours={[]} mode={mode} label="Tab" disabled={false} onOpen={() => {}} onTip={() => {}} />);
  const style = screen.getByTestId('marker-press').getAttribute('style') ?? '';
  view.unmount();
  return style;
};

describe('MarkerPress reach past the page edge', () => {
  it('stays at the marker depth on the desk, so it never covers the chapter tabs', () => {
    expect(press('spread')).not.toContain('calc(max(');
  });

  it('grows outwards on the phone', () => {
    expect(press('single')).toContain('calc(max(');
  });
});
