import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import type { JournalChapterDto } from '@/lib/types';
import { RESCUE } from '../config/membership';
import { rescueEdits } from './rescueEdits';

const copyAt = (revision: number, text: string) => ({ id: 'copy', revision, documentJson: text }) as JournalChapterDto;

function run(copy: () => Promise<JournalChapterDto>, save: (id: string, json: string, revision: number) => Promise<unknown>) {
  return rescueEdits<string>({
    work: { base: 'base', mine: 'mine' },
    copy,
    combine: (_base, mine, theirs) => `${theirs}+${mine}`,
    parse: (json) => json,
    serialize: (doc) => doc,
    save,
    wait: async () => {},
  });
}

describe('rescueEdits', () => {
  it('reads the copy again when it changed meanwhile', async () => {
    const copy = vi.fn().mockResolvedValueOnce(copyAt(1, 'old')).mockResolvedValue(copyAt(2, 'new'));
    const save = vi.fn().mockRejectedValueOnce(new ApiError(409, 'changed')).mockResolvedValue(undefined);
    expect(await run(copy, save)).toBe(true);
    expect(save).toHaveBeenLastCalledWith('copy', 'new+mine', 2);
  });

  it('keeps trying while offline, then gives up', async () => {
    const save = vi.fn().mockRejectedValue(new Error('offline'));
    expect(await run(async () => copyAt(1, 'x'), save)).toBe(false);
    expect(save).toHaveBeenCalledTimes(RESCUE.attempts);
  });

  it('gives up at once when the copy is refused', async () => {
    const save = vi.fn().mockRejectedValue(new ApiError(403, 'no'));
    expect(await run(async () => copyAt(1, 'x'), save)).toBe(false);
    expect(save).toHaveBeenCalledTimes(1);
  });
});
