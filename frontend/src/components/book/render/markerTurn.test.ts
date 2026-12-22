import { afterEach, describe, expect, it } from 'vitest';
import { HIDDEN_POSE, markerPoser } from './markerTurn';

const build = () => {
  document.body.innerHTML = `
    <div data-testid="book-frame" data-book-frame="">
      <div id="sheet"></div>
      <div data-marker-turn>
        <div id="still"></div>
        <div id="from" data-marker-moving="from"></div>
        <div id="to" data-marker-moving="to"></div>
      </div>
    </div>`;
  return markerPoser(document.getElementById('sheet')!);
};
const style = (id: string) => document.getElementById(id)!.style;

describe('markerPoser', () => {
  afterEach(() => (document.body.innerHTML = ''));

  it('poses each travelling slot by its phase', () => {
    build().pose({ transform: 'translateX(4px)' }, HIDDEN_POSE);
    expect(style('from').transform).toBe('translateX(4px)');
    expect(style('from').opacity).toBe('');
    expect(style('to').opacity).toBe('0');
  });

  it('leaves the layer and the resting markers alone, so a frame restyles only what moves', () => {
    build().pose({ opacity: 0.5 }, { opacity: 0.5 });
    expect(document.querySelector('[data-marker-turn]')!.getAttribute('style')).toBeNull();
    expect(document.getElementById('still')!.getAttribute('style')).toBeNull();
  });

  it('a later pose replaces the earlier one whole', () => {
    const poser = build();
    poser.pose({ opacity: 0.5 }, {});
    poser.pose({ transform: 'translateX(1px)' }, {});
    expect(style('from').opacity).toBe('');
  });

  it('clear resets slots that stopped being marked as moving', () => {
    const poser = build();
    poser.pose({ opacity: 0.2, transform: 'translateX(1px)' }, {});
    document.getElementById('from')!.removeAttribute('data-marker-moving');
    poser.clear();
    expect(style('from').opacity).toBe('');
    expect(style('from').transform).toBe('');
  });
});
