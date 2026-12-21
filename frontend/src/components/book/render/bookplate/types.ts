import type { ComponentType, CSSProperties, ReactNode } from 'react';

export interface BookplateDesignProps {
  /** The owner's name: a field while designing, the plain text otherwise (nothing when it is empty). */
  name(style: CSSProperties): ReactNode;
  /** The note line: a field while designing, the text when there is one, nothing otherwise. */
  note(style: CSSProperties): ReactNode;
}

export interface BookplateDesign {
  Render: ComponentType<BookplateDesignProps>;
  /** Where the plate sits on the endpaper, in stage px. */
  box: { left: number; top: number; width: number };
}
