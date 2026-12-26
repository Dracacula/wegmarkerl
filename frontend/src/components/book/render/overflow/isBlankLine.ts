/** Whether the nth line of a text is empty. A rotated box has no upright lines to look at, so there the answer is no. */
export function isBlankLine(text: HTMLElement, nth: number, line: number): boolean {
  const box = text.getBoundingClientRect();
  const scale = box.height / text.offsetHeight;
  if (!(scale > 0) || Math.abs(box.width / text.offsetWidth - scale) > 0.01 || typeof document.createRange !== 'function') return false;
  const top = box.top + (nth - 1) * line * scale;
  const range = document.createRange();
  range.selectNodeContents(text);
  return ![...range.getClientRects()].some((rect) => {
    const middle = (rect.top + rect.bottom) / 2;
    return rect.width > 0 && middle > top && middle < top + line * scale;
  });
}
