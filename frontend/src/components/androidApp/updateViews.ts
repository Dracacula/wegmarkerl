import type { UpdateStep } from '@/lib/androidApp';

export interface UpdateView {
  icon: 'download' | 'busy' | 'failed';
  title: string;
  text: string;
  action?: {
    label: string;
    call: 'installUpdate' | 'cancelUpdate' | 'openInstallSettings';
    variant: 'primary' | 'secondary';
  };
  dismissible: boolean;
}

const retry = { label: 'androidApp.update.retry', call: 'installUpdate', variant: 'primary' } as const;

const failure = (name: 'downloadFailed' | 'damaged' | 'installFailed'): UpdateView => ({
  icon: 'failed',
  title: `androidApp.update.${name}Title`,
  text: `androidApp.update.${name}Text`,
  action: retry,
  dismissible: true,
});

const VIEWS: Partial<Record<UpdateStep, UpdateView>> = {
  available: {
    icon: 'download',
    title: 'app.updateAvailable',
    text: 'androidApp.update.availableText',
    action: { label: 'androidApp.update.update', call: 'installUpdate', variant: 'primary' },
    dismissible: true,
  },
  needsPermission: {
    icon: 'download',
    title: 'androidApp.update.permissionTitle',
    text: 'androidApp.update.permissionText',
    action: { label: 'androidApp.update.allow', call: 'openInstallSettings', variant: 'primary' },
    dismissible: true,
  },
  downloading: {
    icon: 'download',
    title: 'androidApp.update.downloadingTitle',
    text: 'androidApp.update.downloadingText',
    action: { label: 'app.cancel', call: 'cancelUpdate', variant: 'secondary' },
    dismissible: false,
  },
  installing: {
    icon: 'busy',
    title: 'androidApp.update.openingInstaller',
    text: 'androidApp.update.installingText',
    dismissible: false,
  },
  downloadFailed: failure('downloadFailed'),
  downloadDamaged: failure('damaged'),
  installFailed: failure('installFailed'),
};

export const updateViewFor = (step: UpdateStep): UpdateView | undefined => VIEWS[step];
