import { ITEM_TEXT_FIELD } from '../selectors';

const isTyping = (): boolean => document.activeElement?.matches(ITEM_TEXT_FIELD) === true;

/** Keeps others' changes off the page while an item is in the hand or its text is being typed. */
export class NewsHold {
  private gestures = 0;

  constructor(private readonly onRelease: () => void) {}

  get active(): boolean {
    return this.gestures > 0 || isTyping();
  }

  begin = (): (() => void) => {
    this.gestures++;
    let holding = true;
    return () => {
      if (!holding) return;
      holding = false;
      this.gestures--;
      this.onRelease();
    };
  };

  watchTyping = (): (() => void) => {
    // During focusout the field may still count as focused.
    const onFocusOut = () => queueMicrotask(this.onRelease);
    document.addEventListener('focusout', onFocusOut);
    return () => document.removeEventListener('focusout', onFocusOut);
  };
}
