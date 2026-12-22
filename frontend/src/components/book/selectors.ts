export const BOOK_ROOT = '[data-testid="book"]';
export const BOOK_FRAME_NODE = '[data-testid="book-frame"]';
export const PAGE = '[data-testid="book-page"]';
export const DESIGN_PAGE = `${PAGE}[data-mode="design"]`;
/** A sheet the reader can press: a page or the closed cover. */
export const PAPER = `${PAGE}, [data-testid="book-cover"]`;
export const LEFT_LEAF = '[data-testid="book-leaf-left"]';
export const RIGHT_LEAF = '[data-testid="book-leaf-right"]';
export const LEAF = `${LEFT_LEAF}, ${RIGHT_LEAF}`;
export const TURN_LAYERS = '[data-testid="book-turn"], [data-testid="book-board"], [data-testid="book-fade"]';

export const ELEMENT = '[data-element-id]';
export const MARKER = '[data-marker-id]';

export const TEXT_INPUT = 'input, textarea, [contenteditable="true"], [contenteditable=""]';
export const TEXT_FIELD = `${TEXT_INPUT}, select`;
/** Keys pressed here belong to the field or dialog, not to the book. */
export const EDITABLE_TARGET = `${TEXT_FIELD}, [role="dialog"]`;
/** A press on any of these never starts a drag on a design page. */
export const DRAG_IGNORED = 'input, textarea, select, button, a, [contenteditable="true"], [data-no-book-swipe="true"], [data-design-ui="true"]';

export function focusBook(from?: Element): void {
  const book = from ? from.closest<HTMLElement>(BOOK_ROOT) : document.querySelector<HTMLElement>(BOOK_ROOT);
  book?.focus({ preventScroll: true });
}
