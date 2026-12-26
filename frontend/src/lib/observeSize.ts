export function observeSize(node: Element, onResize: () => void, options?: ResizeObserverOptions): (() => void) | undefined {
  if (typeof ResizeObserver === 'undefined') return;
  const observer = new ResizeObserver(onResize);
  observer.observe(node, options);
  return () => observer.disconnect();
}
