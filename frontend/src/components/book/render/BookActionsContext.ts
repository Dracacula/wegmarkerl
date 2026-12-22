import { createContext, useContext } from 'react';

export interface LightboxImage {
  /** The original: loaded only when the photo is opened large. */
  url: string;
  /** The version on the page, shown until the original is there. */
  preview?: string;
  label: string;
}

export interface BookActions {
  /** `origin` is the control that opened it, so focus can return there on close. */
  openLightbox(images: readonly LightboxImage[], index: number, origin?: HTMLElement): void;
  /** Absent on a share link: a visitor never reaches the owner's Atlas. */
  openCountry?(code: string): void;
  /** Typing in an element ended: what was typed becomes one undo step. Absent on a share link. */
  commitEdit?(label: string): void;
  /** Opens the fit step for a photo of the selected gallery. Absent on a share link. */
  fitPhoto?(attachmentId: string): void;
}

export const BookActionsContext = createContext<BookActions | null>(null);

export function useBookActions(): BookActions | null {
  return useContext(BookActionsContext);
}
