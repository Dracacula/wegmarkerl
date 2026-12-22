export function splitLabel(text: string, lines: 1 | 2): string[] {
  const words = text.split(' ');
  if (lines === 1 || words.length < 2) return [text];
  let best = 1;
  let gap = Infinity;
  for (let i = 1; i < words.length; i++) {
    const diff = Math.abs(words.slice(0, i).join(' ').length - words.slice(i).join(' ').length);
    if (diff < gap) {
      gap = diff;
      best = i;
    }
  }
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')];
}

export interface FitInput {
  text: string;
  size: number;
  spacing: number;
  charEm: number;
  maxWidth: number;
}

export function fitScale({ text, size, spacing, charEm, maxWidth }: FitInput): number {
  const width = text.length * (size * charEm + spacing);
  return width <= maxWidth ? 1 : maxWidth / width;
}
