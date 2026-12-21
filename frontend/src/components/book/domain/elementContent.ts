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

/** False for an element a reader would only see as an empty placeholder frame; design mode still shows it so it can be filled or removed. */
export function hasReadableContent(element: JournalElement): boolean {
  if (element.type === 'ticket') return TICKET_IDENTITY_FIELDS.some((field) => Boolean(element[field]?.trim()));
  return true;
}
