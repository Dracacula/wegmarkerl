const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})/;

export function parseIsoDay(iso: string | null | undefined): { year: string; month: string; day: string } | null {
  const match = iso ? ISO_DAY.exec(iso) : null;
  return match ? { year: match[1], month: match[2], day: match[3] } : null;
}
