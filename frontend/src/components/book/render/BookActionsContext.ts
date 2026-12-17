import { createContext, useContext } from 'react';

export interface LightboxImage {
  url: string;
  label: string;
}

export interface BookActions {
  /** `origin` is the control that opened it, so focus can return there on close. */
  openLightbox(images: readonly LightboxImage[], index: number, origin?: HTMLElement): void;
  /** Absent on a share link: a visitor never reaches the owner's Atlas. */
  openCountry?(code: string): void;
}

export const BookActionsContext = createContext<BookActions | null>(null);

export function useBookActions(): BookActions | null {
  return useContext(BookActionsContext);
}
