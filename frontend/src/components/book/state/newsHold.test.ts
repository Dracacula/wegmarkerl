import { afterEach, describe, expect, it, vi } from 'vitest';
import { NewsHold } from './newsHold';

afterEach(() => document.body.replaceChildren());

describe('holding news back', () => {
  it('ends with the last gesture, and each gesture ends once', () => {
    const release = vi.fn();
    const hold = new NewsHold(release);
    const [first, second] = [hold.begin(), hold.begin()];
    first();
    first();
    expect(hold.active).toBe(true);
    second();
    expect(hold.active).toBe(false);
    expect(release).toHaveBeenCalledTimes(2);
  });

  it('lasts while the text of an item is typed, but not in other fields or on a checkbox', async () => {
    document.body.innerHTML = '<div data-element-id="n"><textarea></textarea><input type="text"><input type="checkbox"></div><input id="other" type="text">';
    const release = vi.fn();
    const hold = new NewsHold(release);
    const stop = hold.watchTyping();
    const field = (selector: string) => document.querySelector<HTMLElement>(selector)!;
    for (const text of ['textarea', '[data-element-id] [type="text"]']) {
      field(text).focus();
      expect(hold.active).toBe(true);
    }
    await Promise.resolve();
    release.mockClear();
    field('#other').focus();
    expect(hold.active).toBe(false);
    await Promise.resolve();
    expect(release).toHaveBeenCalledOnce();
    field('[type="checkbox"]').focus();
    expect(hold.active).toBe(false);
    stop();
  });
});
