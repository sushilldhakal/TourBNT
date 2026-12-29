import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { focusManager, QueryClient } from '@tanstack/react-query';
import type { PersistQueryClientOptions } from '@tanstack/react-query-persist-client';
import { AppState } from 'react-native';
import { ApiError } from '@/api/client';

const DAY = 24 * 60 * 60_000;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      // Kept for a month, so a trip can be read in the mountains without a connection.
      gcTime: 30 * DAY,
      // Phones often report "offline" wrongly; a request that fails says so itself.
      networkMode: 'always',
      retry: (count, error) => count < 2 && error instanceof ApiError && (error.status === 0 || error.status >= 500),
    },
    mutations: { networkMode: 'always' },
  },
});

/** Prices and free places must be current, so they are never saved. */
const NEVER_SAVED = new Set(['quote', 'availability', 'guestTrips']);

export const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister: createAsyncStoragePersister({ storage: AsyncStorage, key: 'query-cache' }),
  maxAge: 30 * DAY,
  buster: '1',
  dehydrateOptions: {
    shouldDehydrateQuery: ({ state, queryKey }) => state.status === 'success' && !NEVER_SAVED.has(String(queryKey[0])),
  },
};

AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));
