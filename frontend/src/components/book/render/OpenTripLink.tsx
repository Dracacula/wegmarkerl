import { Luggage } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { SHEET_ICON, SHEET_ROW } from './sheetRows';

export const tripHref = (tripId: string) => `/trips/${tripId}`;

interface Props {
  href: string;
  testId: string;
  onNavigate?(): void;
}

/** The way from a chapter to its trip; only offered where the signed-in reader can open that trip. */
export function OpenTripLink({ href, testId, onNavigate }: Props) {
  const { t } = useTranslation();
  return (
    <Link to={href} data-testid={testId} onClick={onNavigate} className={SHEET_ROW}>
      <Luggage aria-hidden="true" width={18} height={18} className={SHEET_ICON} />
      <span className="min-w-0 flex-1 break-words">{t('book.openTrip')}</span>
    </Link>
  );
}
