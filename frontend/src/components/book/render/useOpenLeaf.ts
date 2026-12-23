import { useEffect, useRef, useState } from 'react';
import { survivingLeaf } from '../domain/bookNavigation';
import { leafIndexOf, type BookLeaf } from '../domain/bookSequence';

/** Which leaf the book is open at. It follows its page when others add, move or remove pages. */
export function useOpenLeaf(sequence: readonly BookLeaf[], startIndex: number) {
  const [leafKey, setLeafKey] = useState<string | null>(null);
  const lastWithLeaf = useRef(sequence);
  const keyed = leafIndexOf(sequence, leafKey);
  const survivor = leafKey !== null && keyed < 0 ? survivingLeaf(lastWithLeaf.current, sequence, leafKey) : undefined;

  useEffect(() => {
    if (survivor) setLeafKey(survivor.key);
    else lastWithLeaf.current = sequence;
  }, [survivor, sequence]);

  const index = keyed >= 0 ? keyed : survivor ? sequence.indexOf(survivor) : startIndex;
  return { index, setLeafKey };
}
