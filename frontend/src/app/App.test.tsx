import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import '@/i18n';
import { appRouteObjects } from './App';

vi.mock('@/pages/SharedTripViewer', () => ({
  SharedTripViewer: () => {
    throw new Error('route render crash');
  },
}));

describe('App routes', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows the app crash screen, not the router default, when a route throws while rendering', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<RouterProvider router={createMemoryRouter(appRouteObjects, { initialEntries: ['/s/abc'] })} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
    expect(screen.queryByText(/Unexpected Application Error/i)).toBeNull();
  });
});
