import type { UseQueryResult } from '@tanstack/react-query';
import { CloudOff } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { ApiError } from '@/api/client';
import { Empty, Loading } from './ui';

/** Loading, failed (with a retry) or the content. Saved data stays on screen when a refresh fails. */
export function QueryView<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.isError) {
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return (
      <Empty
        icon={CloudOff}
        title={missing ? 'Not available any more' : "This didn't load"}
        text={query.error.message}
        action={missing ? undefined : 'Try again'}
        onAction={() => query.refetch()}
      />
    );
  }
  return <Loading />;
}
