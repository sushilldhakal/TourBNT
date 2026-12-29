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
      // Never dropped while the app runs, so all of it can be saved. (A number of days here can overflow the timer.)
      gcTime: Infinity,
      // Phones often report "offline" wrongly; a request that fails says so itself.
      networkMode: 'always',
      retry: (count, error) => count < 2 && error instanceof ApiError && (error.status === 0 || error.status >= 500),
    },
    mutations: { networkMode: 'always' },
  },
});

/**
 * What can be read without a connection: a traveller's own things and the front page. Tours and searches are left
 * out because Android can't read back one saved value of more than 2 MB.
 */
const SAVED = new Set(['me', 'guestBooking', 'home', 'destinations', 'categories']);

export const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister: createAsyncStoragePersister({ storage: AsyncStorage, key: 'query-cache' }),
  maxAge: 30 * DAY,
  buster: '2',
  dehydrateOptions: {
    shouldDehydrateQuery: ({ state, queryKey }) =>
      state.data !== undefined && SAVED.has(String(queryKey[0])) && Date.now() - state.dataUpdatedAt < 30 * DAY,
  },
};

AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));
