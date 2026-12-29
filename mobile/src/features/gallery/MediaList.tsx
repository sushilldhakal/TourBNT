import { useInfiniteQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Check, CloudOff, FileText, Film } from 'lucide-react-native';
import { type ReactElement, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, useWindowDimensions, View } from 'react-native';
import { getMedia, type Media, type MediaKind } from '@/api/work/gallery';
import { Text } from '@/components/Text';
import { Empty, Loading, MAX_WIDTH } from '@/components/ui';
import { ago } from '@/lib/format';
import { radius, space, TOUCH, useTheme } from '@/theme';
import { fileSize, mediaName, mediaUrl } from './logic';

function Tick({ on }: { on: boolean }) {
  const theme = useTheme();
  return (
    <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: on ? theme.primary : '#FFFFFF', backgroundColor: on ? theme.primary : '#00000055', alignItems: 'center', justifyContent: 'center' }}>
      {on && <Check size={16} color={theme.onPrimary} />}
    </View>
  );
}

/** What is loaded so far. Every caller shares it. */
export function useMedia(kind: MediaKind) {
  const query = useInfiniteQuery({
    queryKey: ['me', 'work', 'gallery', kind],
    queryFn: ({ pageParam, signal }) => getMedia(kind, pageParam, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages && last.items.length > 0 ? last.page + 1 : undefined),
  });
  const items: Media[] = [...new Map((query.data?.pages ?? []).flatMap((p) => p.items).map((m) => [m.id, m])).values()];
  return { query, items };
}

interface Props {
  kind: MediaKind;
  /** Ids that are ticked; undefined when nothing is being chosen. */
  chosen?: string[];
  rows?: boolean;
  onPress: (item: Media, all: Media[]) => void;
  onLongPress?: (item: Media) => void;
  header?: (total: number | undefined, all: Media[]) => ReactElement;
  empty: ReactElement;
  /** Inside a sheet, which has its own padding. */
  inset?: boolean;
}

/** The person's files, newest first: pictures as tiles, the rest (or everything, with `rows`) as a list. */
export function MediaList({ kind, chosen, rows = kind !== 'image', onPress, onLongPress, header, empty, inset }: Props) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const [refreshing, setRefreshing] = useState(false);
  const { query, items } = useMedia(kind);
  const columns = rows ? 1 : 3;
  const tile = Math.floor((Math.min(width, MAX_WIDTH) - space.l * 2 - space.s * (columns - 1)) / columns);
  const Icon = kind === 'video' ? Film : FileText;
  return (
    <FlatList
      key={columns}
      numColumns={columns}
      style={inset ? { flexGrow: 0 } : { flex: 1, backgroundColor: theme.bg }}
      data={items}
      extraData={chosen}
      keyExtractor={(m) => m.id}
      columnWrapperStyle={rows ? undefined : { gap: space.s }}
      contentContainerStyle={{ width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', padding: inset ? 0 : space.l, gap: rows ? 0 : space.s, paddingBottom: space.xxl }}
      ListHeaderComponent={header && <View style={{ paddingBottom: space.s }}>{header(query.data?.pages[0]?.totalItems, items)}</View>}
      ListEmptyComponent={
        query.isPending ? <Loading />
        : query.isError ? <Empty icon={CloudOff} title="This didn't load" text={query.error.message} action="Try again" onAction={() => query.refetch()} />
        : empty
      }
      ListFooterComponent={query.isFetchingNextPage ? <ActivityIndicator color={theme.primary} style={{ margin: space.l }} /> : undefined}
      onEndReachedThreshold={0.6}
      onEndReached={() => {
        if (query.hasNextPage && !query.isFetching && !query.isFetchNextPageError) void query.fetchNextPage();
      }}
      refreshing={refreshing}
      onRefresh={inset ? undefined : async () => {
        setRefreshing(true);
        await query.refetch();
        setRefreshing(false);
      }}
      renderItem={({ item }) => {
        const on = !!chosen?.includes(item.id);
        const press = {
          accessibilityRole: chosen ? 'checkbox' as const : 'button' as const,
          accessibilityState: chosen ? { checked: on } : undefined,
          accessibilityLabel: mediaName(item),
          onPress: () => onPress(item, items),
          onLongPress: onLongPress && (() => onLongPress(item)),
        };
        if (!rows) {
          return (
            <Pressable {...press} style={({ pressed }) => ({ width: tile, height: tile, borderRadius: radius.s, overflow: 'hidden', backgroundColor: theme.sunken, opacity: pressed ? 0.7 : 1 })}>
              <Image source={mediaUrl(item)} contentFit="cover" style={{ width: tile, height: tile }} />
              {chosen && <View style={{ position: 'absolute', top: space.xs, right: space.xs }}><Tick on={on} /></View>}
            </Pressable>
          );
        }
        return (
          <Pressable {...press} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: TOUCH + 8, paddingVertical: space.s, borderBottomWidth: 1, borderColor: theme.line, opacity: pressed ? 0.6 : 1 })}>
            {kind === 'image'
              ? <Image source={mediaUrl(item)} contentFit="cover" style={{ width: 56, height: 56, borderRadius: radius.s, backgroundColor: theme.sunken }} />
              : <View style={{ width: 56, height: 56, borderRadius: radius.s, backgroundColor: theme.sunken, alignItems: 'center', justifyContent: 'center' }}><Icon size={24} color={theme.primary} /></View>}
            <View style={{ flex: 1 }}>
              <Text kind="strong" numberOfLines={1}>{mediaName(item)}</Text>
              <Text kind="small" color="muted" numberOfLines={1}>{[item.format?.toUpperCase(), fileSize(item.bytes), ago(item.uploadedAt)].filter(Boolean).join(' · ')}</Text>
            </View>
            {chosen && <Tick on={on} />}
          </Pressable>
        );
      }}
    />
  );
}
