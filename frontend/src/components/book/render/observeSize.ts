export function observeSize(node: Element, onResize: () => void): (() => void) | undefined {
  if (typeof ResizeObserver === 'undefined') return;
  const observer = new ResizeObserver(onResize);
  observer.observe(node);
  return () => observer.disconnect();
}
