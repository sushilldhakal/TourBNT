import type { UseQueryResult } from '@tanstack/react-query';
import type { DashboardHomeSummary } from '@/api/work/common';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';

export function WorkHome({ query }: { query: UseQueryResult<DashboardHomeSummary> }) {
  return <QueryView query={query}>{(summary) => <Text>{summary.kind}</Text>}</QueryView>;
}
