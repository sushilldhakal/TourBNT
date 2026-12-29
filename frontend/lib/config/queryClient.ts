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
            refetchOnMount: false,
            refetchOnReconnect: false,
            // One more try, but not for a record that does not exist.
            retry: (failures: number, error: unknown) => failures < 1 && apiErrorStatus(error) !== 404,
            retryDelay: (attemptIndex: number) => Math.min(1000 * 2 ** attemptIndex, 30000),
            structuralSharing: true,
            networkMode: 'online' as const,
        },
        mutations: {
            retry: 1,
            retryDelay: 1000,
            networkMode: 'online' as const,
        },
    },
};

export function createQueryClient() {
    return new QueryClient(queryClientConfig);
}
