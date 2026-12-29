import { type QueryKey, useInfiniteQuery } from '@tanstack/react-query';
import { CloudOff } from 'lucide-react-native';
import type { ReactElement } from 'react';
import { useState } from 'react';
import { ActivityIndicator, FlatList, View } from 'react-native';
import type { Page } from '@/api/types';
import { space, useTheme } from '@/theme';
import { Button, Empty, Loading, MAX_WIDTH } from './ui';

interface Props<T> {
  queryKey: QueryKey;
  load: (page: number, signal: AbortSignal) => Promise<Page<T>>;
  /** `previous` is the item above, for headings between groups. */
  render: (item: T, previous?: T) => ReactElement;
  empty: ReactElement;
  header?: (total: number | undefined) => ReactElement;
  gap?: number;
}

/** A list that loads the next page as you reach the end. */
export function PagedList<T extends { id: string }>({ queryKey, load, render, empty, header, gap = space.l }: Props<T>) {
  const theme = useTheme();
  const [refreshing, setRefreshing] = useState(false);
  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam, signal }) => load(pageParam, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages && last.items.length > 0 ? last.page + 1 : undefined),
  });
  // An item that moved between two page requests would otherwise be listed twice.
  const items = [...new Map((query.data?.pages ?? []).flatMap((p) => p.items).map((item) => [item.id, item])).values()];
  return (
    <FlatList
      style={{ flex: 1, backgroundColor: theme.bg }}
      data={items}
      keyExtractor={(item) => item.id}
      renderItem={({ item, index }) => render(item, items[index - 1])}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={{ width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', padding: space.l, gap, paddingBottom: space.xxl }}
      ListHeaderComponent={header?.(query.data?.pages[0]?.totalItems)}
      ListEmptyComponent={
        query.isPending ? <Loading />
        : query.isError ? <Empty icon={CloudOff} title="This didn't load" text={query.error.message} action="Try again" onAction={() => query.refetch()} />
        : empty
      }
      ListFooterComponent={
        query.isFetchingNextPage ? <ActivityIndicator color={theme.primary} style={{ margin: space.l }} />
        : query.isFetchNextPageError ? <View style={{ paddingTop: space.m }}><Button kind="soft" title="Load more" onPress={() => query.fetchNextPage()} /></View>
        : undefined
      }
      onEndReachedThreshold={0.6}
      onEndReached={() => {
        if (query.hasNextPage && !query.isFetching && !query.isFetchNextPageError) void query.fetchNextPage();
      }}
      refreshing={refreshing}
      onRefresh={async () => {
        setRefreshing(true);
        await query.refetch();
        setRefreshing(false);
      }}
    />
  );
}
