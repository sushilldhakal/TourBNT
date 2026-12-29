import { QueryClient } from '@tanstack/react-query';
import { apiErrorStatus } from '@/lib/api/apiClient';

/**
 * Shared QueryClient config.
 * Single source of truth for default options.
 */

export const queryClientConfig = {
    defaultOptions: {
        queries: {
            staleTime: 5 * 60 * 1000, // 5 minutes
            gcTime: 10 * 60 * 1000, // 10 minutes
            refetchOnWindowFocus: false,
            // On: only stale data is fetched again. Off, a list marked stale by a save elsewhere never updated.
            refetchOnMount: true,
            refetchOnReconnect: false,
            // One more try, but not for a record that does not exist.
            retry: (failures: number, error: unknown) => failures < 1 && apiErrorStatus(error) !== 404,
            retryDelay: (attemptIndex: number) => Math.min(1000 * 2 ** attemptIndex, 30000),
            structuralSharing: true,
            networkMode: 'online' as const,
        },
        mutations: {
            // Never repeat a write by itself: a booking whose answer was slow would be made twice.
            retry: false,
            networkMode: 'online' as const,
        },
    },
};

export function createQueryClient() {
    return new QueryClient(queryClientConfig);
}
