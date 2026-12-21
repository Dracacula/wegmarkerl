import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { TAPE } from '../../config/elementStyles';
import { TapeStrip } from './TapeStrip';

describe('TapeStrip', () => {
  it('sits inside the top edge of its frame by the configured inset', () => {
    const { container } = render(<TapeStrip />);
    expect((container.firstChild as HTMLElement).style.top).toBe(`calc(${TAPE.insetJu} * var(--ju))`);
  });
});
