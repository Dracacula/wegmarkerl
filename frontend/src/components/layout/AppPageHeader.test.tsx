import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@/i18n';
import { installFakeApp, keepTripsOnPhone, removeFakeApp } from '@/test/fakeAndroidApp';
import { AppHeader } from './Shell';

vi.mock('@/app/AuthContext', () => ({ useOptionalAuth: () => ({ user: { atlasWaiting: 0 } }) }));

const open = (path: string) => {
  installFakeApp({});
  keepTripsOnPhone();
  render(<MemoryRouter initialEntries={[path]}><AppHeader leading="Wegmarkerl" /></MemoryRouter>);
  return screen.queryAllByRole('button');
};

afterEach(removeFakeApp);

describe('the header in the Android app', () => {
  it('leads to atlas and journal from the trips on the device', () => {
    expect(open('/')).toHaveLength(2);
  });

  it('offers no way past the first choice on the app’s own pages', () => {
    expect(open('/app/start')).toHaveLength(0);
  });
});
