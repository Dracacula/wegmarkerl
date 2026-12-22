import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { STICKY_DESIGNS, STICKY_SHAPE } from '../config/stickyDesigns';
import { StickyHint, StickyPaper } from './StickyPaper';

const look = { paper: 'var(--p)', ink: 'var(--i)', type: {} };

describe('StickyPaper', () => {
  it.each(STICKY_DESIGNS.map((d) => d.id))('draws %s on the paper it was given', (design) => {
    render(<StickyPaper {...look} design={design}>text</StickyPaper>);
    expect(screen.getByTestId('sticky-paper')).toHaveAttribute('data-sticky-design', design);
  });

  it('no design is the plain one', () => {
    render(<StickyPaper {...look} />);
    expect(screen.getByTestId('sticky-paper')).toHaveAttribute('data-sticky-design', 'plain');
  });

  it('header off has no band; header on has one, also with an empty title', () => {
    const { rerender } = render(<StickyPaper {...look}>body</StickyPaper>);
    expect(screen.queryByTestId('sticky-band')).toBeNull();
    rerender(<StickyPaper {...look} title="">body</StickyPaper>);
    expect(screen.getByTestId('sticky-band')).toBeInTheDocument();
  });

  it('a long title stays on one line', () => {
    render(<StickyPaper {...look} title="A very long title">body</StickyPaper>);
    expect(screen.getByTestId('sticky-band')).toHaveStyle({ whiteSpace: 'nowrap', textOverflow: 'ellipsis', fontWeight: 700 });
  });

  it('the hint is fainter than text', () => {
    render(<StickyHint>Title</StickyHint>);
    expect(screen.getByText('Title')).toHaveStyle({ opacity: String(STICKY_SHAPE.hintOpacity) });
    expect(STICKY_SHAPE.hintOpacity).toBe(0.7);
  });
});
