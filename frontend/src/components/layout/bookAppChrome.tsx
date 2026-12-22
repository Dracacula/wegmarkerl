import type { BookAppChrome } from '@/components/book';
import { SettingsMenu } from './SettingsMenu';
import { BrandMark } from './Shell';

export const BOOK_APP_CHROME: BookAppChrome = {
  logo: <BrandMark to="/" markOnly />,
  settings: (trigger) => <SettingsMenu trigger={trigger} />,
};
