import type { ReactNode } from 'react';

/** What the hosting page lends the phone bar: the app's mark and its settings menu, so the book stays free of layout code. */
export interface BookAppChrome {
  /** The app mark, linking out of the book. */
  logo: ReactNode;
  /** The app settings menu; a trigger replaces its icon button. */
  settings(trigger?: ReactNode): ReactNode;
  /** The viewer bar's own extra control, shown before settings. */
  end?: ReactNode;
}
