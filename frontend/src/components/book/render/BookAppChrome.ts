import type { ReactNode } from 'react';

export interface BookAppChrome {
  logo: ReactNode;
  settings(trigger?: ReactNode): ReactNode;
  end?: ReactNode;
}
