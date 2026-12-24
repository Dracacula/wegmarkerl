import { act, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import '@/i18n';
import i18n from '@/i18n';
import { ToastProvider } from '@/components/ui';
import type { AppState } from '@/lib/androidApp';
import { installFakeApp, keepTripsOnPhone } from '@/test/fakeAndroidApp';
import AndroidAppPages from './AndroidAppPages';

/** Just enough of a person's hands; the project has no user-event. */
export const user = {
  click: (element: Element) =>
    act(async () => {
      (element as HTMLElement).focus();
      fireEvent.click(element);
    }),
  type: (element: Element, text: string) =>
    act(async () => {
      (element as HTMLElement).focus();
      fireEvent.change(element, { target: { value: (element as HTMLInputElement).value + text } });
    }),
  escape: () =>
    act(async () => {
      fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    }),
};

export const STATE: AppState = {
  mode: 'phone',
  serverOrigin: null,
  appVersion: '0.5.0',
  phoneTrips: 2,
  offerCopy: false,
  update: { step: 'none', version: null, received: 0, total: 0 },
};

export const SERVER_STATE: AppState = { ...STATE, mode: 'server', serverOrigin: 'https://trips.example.com' };

export function openAppPage(path: string, state: Partial<AppState> = {}, answers: Record<string, unknown> = {}) {
  void i18n.changeLanguage('en');
  const app = installFakeApp({
    state: { ...STATE, ...state },
    usePhone: null,
    openServer: null,
    discardBackup: null,
    ...answers,
  });
  keepTripsOnPhone();
  const router = createMemoryRouter(
    [
      { path: '/', element: <p>trip list</p> },
      { path: '/app/*', element: <AndroidAppPages /> },
    ],
    { initialEntries: [path] }
  );
  render(
    <ToastProvider>
      <RouterProvider router={router} />
    </ToastProvider>
  );
  /** Index of the latest request for a method, to answer it by hand. */
  const last = (method: string) => app.sent.map((message) => message.method).lastIndexOf(method);
  return { app, router, last, tripList: () => screen.findByText('trip list') };
}
