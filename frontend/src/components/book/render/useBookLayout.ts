import { useMediaQuery } from '@/lib/useMediaQuery';
import { LANDSCAPE_PHONE_MEDIA_QUERY, SPREAD_MEDIA_QUERY } from '../config/shell';
import { bookLayout, type BookLayout } from '../domain/bookLayout';

export function useBookLayout(): BookLayout & { landscapePhone: boolean } {
  const wide = useMediaQuery(SPREAD_MEDIA_QUERY, true);
  const landscapePhone = useMediaQuery(LANDSCAPE_PHONE_MEDIA_QUERY, false);
  return { ...bookLayout({ wide, landscapePhone }), landscapePhone };
}
