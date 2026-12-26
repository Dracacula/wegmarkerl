import { QueryClient } from '@tanstack/react-query';
import { keepsTripsOnPhone } from './androidApp';

// Without a connection queries would wait for one, although trips on this phone never need it.
const networkMode = keepsTripsOnPhone() ? 'always' : 'online';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      networkMode,
      staleTime: 30_000,
      retry: (failureCount, error) => {
        if (error instanceof Error && 'status' in error) {
          const status = (error as { status: number }).status;
          if (status === 401 || status === 403 || status === 404) return false;
        }
        return failureCount < 1;
      },
      refetchOnWindowFocus: false,
    },
    mutations: { networkMode },
  },
});
