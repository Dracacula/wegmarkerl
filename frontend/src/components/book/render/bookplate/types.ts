import type { ComponentType, CSSProperties, ReactNode } from 'react';

export interface BookplateDesignProps {
  name(style: CSSProperties): ReactNode;
  note(style: CSSProperties): ReactNode;
}

export interface BookplateDesign {
  Render: ComponentType<BookplateDesignProps>;
  box: { left: number; top: number; width: number };
}
