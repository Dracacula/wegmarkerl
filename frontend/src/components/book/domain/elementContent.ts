import type { JournalElement, TicketElement } from './chapterTypes';

const TICKET_IDENTITY_FIELDS = [
  'originCode',
  'originLabel',
  'destinationCode',
  'destinationLabel',
  'carrier',
  'lineNumber',
  'bookingRef',
] as const satisfies readonly (keyof TicketElement)[];

export function hasReadableContent(element: JournalElement): boolean {
  if (element.type === 'ticket') return TICKET_IDENTITY_FIELDS.some((field) => Boolean(element[field]?.trim()));
  return true;
}
