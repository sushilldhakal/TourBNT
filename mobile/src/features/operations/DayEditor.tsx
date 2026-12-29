import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { BedDouble, Car, type LucideIcon, Plus, UserRound, Utensils, X } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { Pressable, View } from 'react-native';
import * as Api from '@/api/work/operations';
import { type Option, Select } from '@/components/form';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Button, Card, Field, Notice, Pill, Screen, styles } from '@/components/ui';
import { plural, words } from '@/lib/format';
import { space, TOUCH, useTheme } from '@/theme';
import { OPERATIONS } from './AttentionBoard';
import { dayChange, dayKeyOf, fullDay, type OnDay, type SupplierRow, supplierRows } from './logic';
import { openTour } from './parts';
import { DayPlan } from './TripCards';

const ROLES: { role: Api.DayRole; label: string; add: string; icon: LucideIcon; hint?: string }[] = [
  { role: 'accommodation', label: 'Hotel or guesthouse', add: 'Add a stay', icon: BedDouble },
  { role: 'meals', label: 'Restaurants', add: 'Add a restaurant', icon: Utensils, hint: 'Add one per meal.' },
  { role: 'transport', label: 'Transport', add: 'Add transport', icon: Car },
  { role: 'guide', label: 'Guides', add: 'Add a guide', icon: UserRound },
];

const toOption = (o: Api.SupplierOption): Option => ({ value: o.id, label: o.name, text: [words(o.type), o.rating > 0 && `★ ${o.rating.toFixed(1)}`].filter(Boolean).join(', ') });

/** After a change: the board, the timeline and the tour's own page show the same suppliers. */
function useDone() {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: OPERATIONS });
    void client.invalidateQueries({ queryKey: ['me', 'work', 'tours'] });
    if (router.canGoBack()) router.back();
    else router.replace('/work/operations/timeline');
  };
}

/** Hands one date to another business; the itinerary all departures share stays as it is. */
function LostRequest({ lost, date, options, loading }: { lost: Api.ClosedRequest; date: string; options: Api.SupplierOption[]; loading: boolean }) {
  const [pick, setPick] = useState<string | null>(null);
  const done = useDone();
  const send = useMutation({ mutationFn: () => Api.reassignRequest(lost.requestId, pick!), onSuccess: done });
  const role = ROLES.find((r) => r.role === lost.role)?.label.toLowerCase() ?? lost.role;
  return (
    <Card>
      <Pill tone="bad" label={lost.status === 'expired' ? 'No reply' : 'Declined'} />
      <Text>{lost.partnerName} {lost.status === 'expired' ? "didn't reply" : 'declined'} ({role}) for {fullDay(date)}.</Text>
      <Select label="Ask another business" options={options.map(toOption)} value={pick} onChange={setPick} placeholder={loading ? 'Loading' : options.length ? 'Choose a business' : 'No other suppliers here'} disabled={!options.length} hint="Only this date changes. Other departures keep their supplier." />
      {send.isError && <Notice tone="bad">{send.error.message}</Notice>}
      <Button title="Send request" disabled={!pick} busy={send.isPending} onPress={() => send.mutate()} />
    </Card>
  );
}

function Supplier({ row, label, options, loading, taken, place, onPick, onRemove }: {
  row: SupplierRow; label: string; options: Api.SupplierOption[]; loading: boolean; taken: string[]; place: string | null; onPick: (option: Api.SupplierOption) => void; onRemove: () => void;
}) {
  const theme = useTheme();
  const locked = row.confirmedRequests > 0;
  const unlinked = !row.businessPartnerId && (row.openForAll || row.name);
  const elsewhere = !!row.businessPartnerId && !loading && !options.some((o) => o.id === row.businessPartnerId);
  return (
    <View style={{ gap: space.xs }}>
      <View style={[styles.row, { alignItems: 'flex-end' }]}>
        <View style={{ flex: 1 }}>
          {unlinked ? (
            <View style={{ gap: space.xs }}>
              <Text kind="label">{row.openForAll ? 'Open slot' : 'Not linked to a business'}</Text>
              <View style={[styles.input, { justifyContent: 'center', backgroundColor: theme.sunken, borderColor: theme.line }]}><Text>{row.openForAll ? 'Any approved business can apply' : row.name}</Text></View>
            </View>
          ) : (
            <Select
              label={row.businessPartnerId ? 'Supplier' : 'New supplier'}
              options={options.filter((o) => !taken.includes(o.id) || o.id === row.businessPartnerId).map(toOption)}
              value={row.businessPartnerId}
              valueLabel={row.name}
              placeholder={loading ? 'Loading' : options.length ? 'Choose a supplier' : 'No suppliers in this destination'}
              disabled={locked}
              onChange={(id) => { const option = options.find((o) => o.id === id); if (option && id !== row.businessPartnerId) onPick(option); }}
            />
          )}
        </View>
        {!locked && (
          <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${row.name || label}`} onPress={onRemove} style={{ width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' }}>
            <X size={22} color={theme.danger} />
          </Pressable>
        )}
      </View>
      {locked && <Text kind="small" color="muted">{row.name} has confirmed {plural(row.confirmedRequests, 'upcoming date')}, also for other departures of this tour, so they can’t be replaced here. If they decline a date, you can hand over just that date.</Text>}
      {!locked && row.liveRequests > 0 && <Text kind="small" color="warn">{row.name} has {plural(row.liveRequests, 'open request')}. If you replace or remove them, those are declined and they are told.</Text>}
      {elsewhere && !!place && <Text kind="small" color="warn">{row.name} isn’t listed for {place}. Pick another, or keep them if that’s intended.</Text>}
    </View>
  );
}

function Form({ row, day, dayKey, detail, heading, onRefresh }: OnDay & { dayKey: string; detail: Api.DayDetail; heading: ReactNode; onRefresh: () => Promise<unknown> }) {
  const theme = useTheme();
  const done = useDone();
  const [saved] = useState(() => ({ destinationId: detail.destinationId, place: detail.place, rows: supplierRows(detail.partners) }));
  const [destinationId, setDestinationId] = useState(saved.destinationId);
  const [place, setPlace] = useState(saved.place);
  const [rows, setRows] = useState(saved.rows);
  const [added, setAdded] = useState(0);
  const destinations = useQuery({ queryKey: [...OPERATIONS, 'destinations'], queryFn: Api.getDestinationOptions, staleTime: 5 * 60_000 });
  const suppliers = useQuery({ queryKey: [...OPERATIONS, 'supplier-options', destinationId], queryFn: () => Api.getSupplierOptions(destinationId) });

  const change = dayChange(destinationId, place, rows);
  const dirty = JSON.stringify(change) !== JSON.stringify(dayChange(saved.destinationId, saved.place, saved.rows));
  const save = useMutation({ mutationFn: () => Api.saveDay(row.tourId, dayKey, change), onSuccess: done });
  const placeName = destinations.data?.find((d) => d.value === destinationId)?.label ?? detail.destinationName;
  const guess = destinationId !== saved.destinationId ? '' : detail.destinationSource === 'text' ? ' Guessed from the day’s place name, so check it.' : detail.destinationSource === 'tour' ? ' Using the tour’s main destination.' : '';

  return (
    <Screen
      onRefresh={onRefresh}
      footer={(
        <>
          {save.isError && <Notice tone="bad">{save.error.message}</Notice>}
          <Button title="Save changes" disabled={!dirty} busy={save.isPending} onPress={() => save.mutate()} />
        </>
      )}
    >
      {heading}
      <View style={{ gap: space.xs }}><DayPlan day={day} /></View>
      {detail.closedRequests.map((lost) => (
        <LostRequest key={lost.requestId} lost={lost} date={day.date} loading={suppliers.isPending} options={(suppliers.data?.[lost.role as Api.DayRole] ?? []).filter((o) => o.id !== lost.businessPartnerId)} />
      ))}
      <Notice tone="warn">All departures of {row.title} share this itinerary. A change below applies to all of them, not only this date.</Notice>
      <Select
        label="Destination"
        options={destinations.data ?? []}
        value={destinationId}
        valueLabel={detail.destinationName ?? undefined}
        onChange={setDestinationId}
        busy={destinations.isPending}
        placeholder={destinations.isPending ? 'Loading' : 'Choose a destination'}
        error={destinations.error?.message}
        hint={`${destinationId ? 'Suppliers below are limited to this destination.' : 'Choose one to see the suppliers that serve it.'}${guess}`}
      />
      <Field label="Place on the day card" value={place} onChangeText={setPlace} maxLength={200} placeholder="Namche to Tengboche" />
      {suppliers.isError && <Notice tone="bad">{suppliers.error.message}</Notice>}
      {ROLES.map(({ role, label, add, icon: Icon, hint }) => {
        const mine = rows.filter((r) => r.role === role);
        return (
          <Card key={role} style={{ gap: space.m }}>
            <View style={styles.row}>
              <Icon size={20} color={theme.primary} />
              <Text kind="strong" style={{ flex: 1 }}>{label}</Text>
            </View>
            {!mine.length && <Text kind="small" color="muted">None set for this day.</Text>}
            {mine.map((r) => (
              <Supplier
                key={r.key}
                row={r}
                label={label}
                options={suppliers.data?.[role] ?? []}
                loading={!suppliers.data}
                taken={mine.flatMap((x) => x.businessPartnerId ?? [])}
                place={placeName}
                onPick={(o) => setRows(rows.map((x) => (x.key === r.key ? { ...x, businessPartnerId: o.id, name: o.name, openForAll: false, liveRequests: 0, confirmedRequests: 0 } : x)))}
                onRemove={() => setRows(rows.filter((x) => x.key !== r.key))}
              />
            ))}
            {!!hint && <Text kind="small" color="muted">{hint}</Text>}
            <Button
              kind="soft"
              icon={Plus}
              title={add}
              disabled={!destinationId}
              onPress={() => {
                setRows([...rows, { key: `new-${added}`, role, businessPartnerId: null, name: '', openForAll: false, liveRequests: 0, confirmedRequests: 0 }]);
                setAdded(added + 1);
              }}
            />
          </Card>
        );
      })}
      <Button kind="soft" title="Open the itinerary" onPress={() => openTour(row.tourId, day.index)} />
    </Screen>
  );
}

export function DayEditor({ row, day, heading }: OnDay & { heading: ReactNode }) {
  const dayKey = dayKeyOf(day);
  const query = useQuery({ queryKey: [...OPERATIONS, 'day', row.tourId, dayKey, day.date], queryFn: () => Api.getDayDetail(row.tourId, dayKey, day.date), staleTime: Infinity, refetchOnMount: 'always', gcTime: 0 });
  if (query.isError && !query.data) {
    return (
      <Screen onRefresh={query.refetch}>
        {heading}
        <Notice tone="bad">{query.error.message}</Notice>
        <Button title="Try again" onPress={() => void query.refetch()} />
        <Button kind="soft" title="Open the itinerary" onPress={() => openTour(row.tourId, day.index)} />
      </Screen>
    );
  }
  // The form starts from what is saved, and starts again when that is loaded anew: only on a pull, never behind someone's edits.
  return <QueryView query={query}>{(detail) => <Form key={query.dataUpdatedAt} row={row} day={day} dayKey={dayKey} detail={detail} heading={heading} onRefresh={query.refetch} />}</QueryView>;
}
