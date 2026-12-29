import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { addIsoDays, diffIsoDays, eachIsoDate, EPG_STATUSES, type EpgStatusFilter, parseIsoDate, UserRole } from '@tourbnt/shared';
import { Stack, useLocalSearchParams } from 'expo-router';
import { CalendarRange, ChevronLeft, ChevronRight, CloudOff, SlidersHorizontal } from 'lucide-react-native';
import { useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { getMyBusinesses } from '@/api/work/common';
import { getTimeline } from '@/api/work/operations';
import { Filters, MonthPicker, SearchField, Select, useSettled } from '@/components/form';
import { Sheet } from '@/components/Sheet';
import { Text } from '@/components/Text';
import { Button, Chip, Empty, Loading, MAX_WIDTH, Notice, styles } from '@/components/ui';
import { workScreen } from '@/components/work';
import { OPERATIONS } from '@/features/operations/AttentionBoard';
import { DayStrip } from '@/features/operations/DayStrip';
import { agenda, dayMarks, dayWithWeekday, type Range, windowFor } from '@/features/operations/logic';
import { OnDayCard, shortRange, TripCard } from '@/features/operations/TripCards';
import { today, words } from '@/lib/format';
import { useSession } from '@/store/session';
import { space, TOUCH, useTheme } from '@/theme';

const RANGES = [{ value: '14', label: '2 weeks' }, { value: '28', label: '4 weeks' }, { value: '42', label: '6 weeks' }];
/** What two of the filters mean for a business that only sees its own requests. */
const MINE: Partial<Record<EpgStatusFilter, string>> = { attention: 'Declined or expired', delayed: 'Countered' };
const choices = (all: string, names: string[] = []) => [{ value: '', label: all }, ...names.map((name) => ({ value: name, label: name }))];

function Arrow({ by, onPress }: { by: 1 | -1; onPress: () => void }) {
  const theme = useTheme();
  const Icon = by < 0 ? ChevronLeft : ChevronRight;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={by < 0 ? 'Earlier dates' : 'Later dates'} onPress={onPress} style={{ width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' }}>
      <Icon size={24} color={theme.ink} />
    </Pressable>
  );
}

/**
 * Departures by calendar day. Operators see their tours, businesses the trips that need them. A computer shows a grid
 * of trips and days; here you pick a day and see who is on the road, or a trip and see its days.
 */
function Timeline() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ date?: string; q?: string }>();
  const { user } = useSession();
  const now = today();
  const operator = user?.roles === UserRole.ADMIN || user?.roles === UserRole.SELLER;
  const businesses = useQuery({ queryKey: ['me', 'businesses'], queryFn: getMyBusinesses, enabled: operator });
  const [mine, setMine] = useState(false);
  const partner = !operator || (mine && !!businesses.data?.length);

  const asked = parseIsoDate(params.date);
  const [range, setRange] = useState<Range>(14);
  const [chosen, setChosen] = useState(asked ?? now);
  const [from, setFrom] = useState(() => windowFor(14, asked ?? now).from);
  const [view, setView] = useState<'day' | 'trip'>('day');
  const [status, setStatus] = useState<EpgStatusFilter>('all');
  const [search, setSearch] = useState(params.q ?? '');
  const [filters, setFilters] = useState({ destination: '', guide: '', transport: '' });
  const [filtering, setFiltering] = useState(false);
  const [picking, setPicking] = useState(false);
  const q = useSettled(search.trim());

  const to = addIsoDays(from, range - 1);
  const ask = { from, to, today: now, scope: partner ? 'partner' as const : 'all' as const, status, q, destination: filters.destination, ...(partner ? {} : { guide: filters.guide, transport: filters.transport }) };
  const query = useQuery({ queryKey: [...OPERATIONS, 'timeline', ask], queryFn: () => getTimeline(ask), placeholderData: keepPreviousData });
  const { data } = query;
  const rows = data?.departures ?? [];
  const marks = dayMarks(rows, partner);
  const here = agenda(rows, chosen);
  const next = eachIsoDate(addIsoDays(chosen, 1), to).find((d) => marks.has(d));
  const active = [filters.destination, !partner && filters.guide, !partner && filters.transport].filter(Boolean).length;

  const goTo = (date: string, days = range) => {
    setChosen(date);
    setFrom(windowFor(days, date).from);
  };
  const shift = (by: 1 | -1) => {
    const step = (range === 42 ? 14 : 7) * by;
    const start = addIsoDays(from, step);
    setFrom(start);
    if (chosen < start) setChosen(start);
    else if (diffIsoDays(start, chosen) >= range) setChosen(addIsoDays(start, range - 1));
  };
  const set = (name: keyof typeof filters) => (value: string) => setFilters({ ...filters, [name]: value });

  const c = data?.counts;

  const header = (
    <View style={{ gap: space.m }}>
      {operator && !!businesses.data?.length && (
        <Filters options={[{ value: 'all', label: 'All tours' }, { value: 'mine', label: 'My business' }]} value={partner ? 'mine' : 'all'} onChange={(v) => setMine(v === 'mine')} />
      )}
      <View style={styles.row}>
        <View style={{ flex: 1 }}><SearchField value={search} onChange={setSearch} placeholder={partner ? 'Trip or place' : 'Tour, guide or place'} /></View>
        <Chip icon={SlidersHorizontal} label={active ? `Filters ${active}` : 'Filters'} on={filtering || active > 0} onPress={() => setFiltering(!filtering)} />
      </View>
      {filtering && (
        <View style={{ gap: space.m }}>
          <Select label="Destination" options={choices('All destinations', data?.facets.destinations)} value={filters.destination} onChange={set('destination')} />
          {!partner && <Select label="Guide" options={choices('All guides', data?.facets.guides)} value={filters.guide} onChange={set('guide')} />}
          {!partner && <Select label="Transport" options={choices('All transport', data?.facets.transports)} value={filters.transport} onChange={set('transport')} />}
          <Select label="Show" options={RANGES} value={String(range)} onChange={(v) => { const days = Number(v) as Range; setRange(days); if (diffIsoDays(from, chosen) >= days) setChosen(from); }} />
          {active > 0 && <Button kind="plain" title="Clear filters" onPress={() => setFilters({ destination: '', guide: '', transport: '' })} />}
        </View>
      )}
      <Filters options={EPG_STATUSES.map((s) => { const name = (partner && MINE[s]) || words(s); return { value: s, label: c ? `${name} ${c[s]}` : name }; })} value={status} onChange={setStatus} />

      <View style={styles.row}>
        <Chip label="By day" on={view === 'day'} onPress={() => setView('day')} />
        <Chip label="By trip" on={view === 'trip'} onPress={() => setView('trip')} />
        <View style={{ flex: 1 }} />
        <Chip label="Today" onPress={() => goTo(now)} />
      </View>
      <View style={[styles.row, { marginHorizontal: -space.m }]}>
        <Arrow by={-1} onPress={() => shift(-1)} />
        <Pressable accessibilityRole="button" accessibilityLabel={`${shortRange(from, to)}. Go to a date`} onPress={() => setPicking(true)} style={{ flex: 1, minHeight: TOUCH, justifyContent: 'center' }}>
          <Text kind="strong" center color="primary">{shortRange(from, to)}</Text>
        </Pressable>
        <Arrow by={1} onPress={() => shift(1)} />
      </View>
      {view === 'day' && <DayStrip dates={eachIsoDate(from, to)} value={chosen} onChange={setChosen} marks={marks} />}
      {view === 'day' && <Text kind="heading" style={{ marginTop: space.s }}>{chosen === now ? 'Today, ' : ''}{dayWithWeekday(chosen)}</Text>}
      {query.isRefetchError && <Notice tone="warn">These dates didn’t load: {query.error.message}</Notice>}
      {!!data?.truncated && <Notice tone="warn">Showing the first {rows.length} of {data.totalMatched} departures. Choose fewer dates or use the filters to see the rest.</Notice>}
      <Sheet open={picking} onClose={() => setPicking(false)} title="Go to a date">
        <MonthPicker value={chosen} onChange={(d) => { goTo(d); setPicking(false); }} />
      </Sheet>
    </View>
  );

  const empty = query.isPending ? <Loading />
    : query.isError && !data ? <Empty icon={CloudOff} title="This didn't load" text={query.error.message} action="Try again" onAction={() => query.refetch()} />
    : view === 'day' && rows.length > 0
      ? <Empty icon={CalendarRange} title={partner ? 'Nothing for you this day' : 'Nobody is on the road'} text={next ? undefined : 'Nothing later in these dates either.'} action={next ? `Go to ${dayWithWeekday(next, false)}` : undefined} onAction={next ? () => setChosen(next) : undefined} />
      : <Empty icon={CalendarRange} title={partner ? 'Nothing asked of your business' : 'No departures in these dates'} text={partner ? 'When a tour operator asks for your business on a date, it shows up here. Try other dates or filters.' : "Try other dates or filters. Draft tours don't show here."} />;

  const items = view === 'day' ? here.map((x) => ({ key: x.row.id, node: <OnDayCard {...x} partner={partner} /> })) : rows.map((row) => ({ key: row.id, node: <TripCard key={String(partner)} row={row} partner={partner} /> }));
  return (
    <>
      <Stack.Screen options={{ title: partner ? 'Daily operations' : 'Tour timeline' }} />
      <FlatList
        style={{ flex: 1, backgroundColor: theme.bg }}
        data={items}
        keyExtractor={(x) => x.key}
        renderItem={({ item }) => item.node}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', padding: space.l, gap: space.m, paddingBottom: space.xxl }}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        refreshing={false}
        onRefresh={() => void query.refetch()}
      />
    </>
  );
}

export default workScreen('/work/operations/timeline', 'Tour timeline', Timeline);
