export function journalPath(tripId?: string): string {
  return tripId ? `/journal/${encodeURIComponent(tripId)}` : '/journal';
}

export function isJournalPath(pathname: string): boolean {
  return pathname === '/journal' || pathname.startsWith('/journal/');
}

export function isAtlasPath(pathname: string): boolean {
  return pathname === '/atlas' || pathname.startsWith('/atlas/');
}
