import { createContext, useContext } from 'react';
import type { LightboxImage } from '../domain/photoImage';

export type { LightboxImage };

export interface BookActions {
  openLightbox(images: readonly LightboxImage[], index: number, origin?: HTMLElement): void;
  openCountry?(code: string): void;
  commitEdit?(label: string): void;
  fitPhoto?(attachmentId: string): void;
  openTogether?(): void;
}

export const BookActionsContext = createContext<BookActions | null>(null);

export function useBookActions(): BookActions | null {
  return useContext(BookActionsContext);
}
