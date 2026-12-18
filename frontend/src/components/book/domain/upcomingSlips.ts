export interface SlipChapter {
  tripId: string;
  title: string;
  days: number;
}

export interface SlipSpec {
  kind: 'starts' | 'share';
  title: string;
  days: number;
}

interface Pages {
  left?: SlipChapter;
  right?: SlipChapter;
}

const spec = (kind: SlipSpec['kind'], chapter: SlipChapter): SlipSpec => ({ kind, title: chapter.title, days: chapter.days });

export function upcomingSlips({ left, right }: Pages): { left?: SlipSpec[]; right?: SlipSpec[] } {
  if (left && right) {
    return left.tripId === right.tripId
      ? { left: [spec('starts', left)], right: [spec('share', right)] }
      : { left: [spec('starts', left)], right: [spec('starts', right)] };
  }
  const only = left ?? right;
  if (!only) return {};
  const both = [spec('starts', only), spec('share', only)];
  return left ? { left: both } : { right: both };
}
