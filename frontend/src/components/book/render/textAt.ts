const PICTURE = '[data-element-type="stamp"], [data-element-type="sticker"], [data-element-type="map"], svg, [aria-hidden="true"]';

type CaretDocument = {
  caretPositionFromPoint?(x: number, y: number): { offsetNode: Node } | null;
  caretRangeFromPoint?(x: number, y: number): { startContainer: Node } | null;
};

function caretNode(x: number, y: number): Node | undefined {
  const doc = document as unknown as CaretDocument;
  return doc.caretPositionFromPoint ? doc.caretPositionFromPoint(x, y)?.offsetNode : doc.caretRangeFromPoint?.(x, y)?.startContainer;
}

/** The element box does not count: blank beside text is paper, although a caret is still reported there. */
export function isOnText(pressed: Element, x: number, y: number): boolean {
  const node = caretNode(x, y);
  if (!(node instanceof Text) || !node.data.trim() || !pressed.contains(node)) return false;
  const host = node.parentElement!;
  if (host.closest(PICTURE) || getComputedStyle(host).userSelect === 'none') return false;
  const range = document.createRange();
  range.selectNodeContents(node);
  return Array.from(range.getClientRects?.() ?? []).some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);
}
