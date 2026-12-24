import { renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { useStableCallback } from './useStableCallback';

it('keeps its identity and runs the newest handler', () => {
  const { result, rerender } = renderHook(({ factor }) => useStableCallback((n: number) => n * factor), { initialProps: { factor: 2 } });
  const first = result.current;
  expect(first(3)).toBe(6);
  rerender({ factor: 5 });
  expect(result.current).toBe(first);
  expect(first(3)).toBe(15);
});
