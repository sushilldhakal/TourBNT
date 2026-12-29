import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { CircleCheck, Mail, Phone, Repeat2, RouteIcon, TriangleAlert } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import * as Api from '@/api/work/operations';
import { Filters, SearchField, Select, useSettled } from '@/components/form';
import { PagedList } from '@/components/PagedList';
import { Text } from '@/components/Text';
import { Button, Card, Chip, Empty, Notice, styles } from '@/components/ui';
import { Stats, useAct } from '@/components/work';
import { confirm } from '@/lib/dialog';
import { count, day, plural } from '@/lib/format';
import { space, useTheme } from '@/theme';
import { call, email } from './contact';
import { askLabel, counterLabel, dayWithWeekday, whenLabel } from './logic';
import { openTour, RequestPill, roleOf } from './parts';
import { ReplaceSheet } from './ReplaceSheet';

export const OPERATIONS = ['me', 'work', 'operations'];
const KEY = [...OPERATIONS, 'attention'];

const FILTERS = [
  { value: 'all', label: 'All open', hint: '' },
  { value: 'declined', label: 'Declined', hint: 'The supplier said no. Replace them or ask again.' },
  { value: 'expired', label: 'No reply', hint: 'The request ran out without an answer. Call them, ask again or replace them.' },
  { value: 'countered', label: 'Change proposed', hint: 'The supplier proposed something different. Accept or decline it.' },
  { value: 'pending', label: 'Waiting', hint: 'Asked, not answered yet.' },
  { value: 'held', label: 'Held', hint: "The supplier is holding it but hasn't confirmed." },
];

function Item({ item }: { item: Api.AttentionItem }) {
  const theme = useTheme();
  // The tour's own page shows the same requests.
  const act = useAct(OPERATIONS, ['me', 'work', 'tours'], ['me', 'work', 'summary']);
  const [busy, setBusy] = useState<string | null>(null);
  const [replacing, setReplacing] = useState(false);
  const run = async (name: string, work: () => Promise<unknown>) => {
    setBusy(name);
    await act(work);
    setBusy(null);
  };
  const role = roleOf(item.role);
  const Icon = role.icon;
  const lost = item.status === 'declined' || item.status === 'expired';
  return (
    <Card style={{ gap: space.m }}>
      <View style={{ gap: space.xs }}>
        <View style={[styles.row, { alignItems: 'flex-start' }]}>
          <Icon size={20} color={theme.primary} style={{ marginTop: 2 }} />
          <Text kind="strong" style={{ flex: 1 }}>{item.partnerName}</Text>
        </View>
        <Text kind="small">{[role.label, askLabel(item)].filter(Boolean).join(': ')}</Text>
        <Text kind="small" color="muted">{item.tourTitle}{item.tourCode ? ` (${item.tourCode})` : ''}</Text>
        {item.bookedTravellers > 0 && <Text kind="small">{plural(item.bookedTravellers, 'traveller')} booked</Text>}
      </View>
      <RequestPill status={item.status} />
      {item.status === 'countered' && <Notice tone="warn">Proposed instead: {counterLabel(item)}</Notice>}
      {item.status !== 'countered' && !!item.responseNotes && <Text kind="small" color="muted">Supplier’s note: “{item.responseNotes}”</Text>}
      {item.status === 'countered' && (
        <View style={styles.row}>
          <Button grow title="Accept" busy={busy === 'accept'} disabled={!!busy} onPress={() => void run('accept', () => Api.answerCounter(item.tourId, item.id, true))} />
          <Button grow kind="soft" title="Decline" busy={busy === 'decline'} disabled={!!busy} onPress={() => void run('decline', () => Api.answerCounter(item.tourId, item.id, false))} />
        </View>
      )}
      {lost && <Button kind="soft" title="Ask again" busy={busy === 'ask'} disabled={!!busy} onPress={() => void run('ask', () => Api.askAgain(item.tourId, item.id))} />}
      <View style={[styles.row, { flexWrap: 'wrap' }]}>
        <Chip icon={Repeat2} label={busy === 'replace' ? 'Replacing…' : 'Replace'} onPress={() => { if (!busy) setReplacing(true); }} />
        {!!item.partnerPhone && <Chip icon={Phone} label={item.partnerPhone} onPress={() => call(item.partnerPhone!)} />}
        {!!item.partnerEmail && <Chip icon={Mail} label="Email" onPress={() => email(item.partnerEmail!, `${item.tourTitle}: ${day(item.serviceDate)}`)} />}
        <Chip icon={RouteIcon} label="Itinerary" onPress={() => openTour(item.tourId)} />
      </View>
      {replacing && (
        <ReplaceSheet
          role={item.role}
          current={item.businessPartnerId}
          destinationId={item.tourDestinationId}
          onClose={() => setReplacing(false)}
          onPick={async (partner) => {
            setReplacing(false);
            // iOS shows the question only once the panel is gone.
            await new Promise((done) => setTimeout(done, 350));
            // A closed request can be handed over by itself, so the tour keeps its supplier on other dates.
            const text = lost
              ? `${partner.name} is asked for ${day(item.serviceDate)}. Other dates keep their supplier.`
              : `${partner.name} takes over this day of the tour and is asked for every date that isn't confirmed yet. ${item.partnerName} is told.`;
            if (await confirm(`Replace ${item.partnerName}?`, text, 'Replace')) {
              await run('replace', () => (lost ? Api.reassignRequest(item.id, partner.id) : Api.replaceSupplier(item.tourId, item.tourItineraryPartnerId, partner)));
            }
          }}
        />
      )}
    </Card>
  );
}

/** Every upcoming supplier request that isn't confirmed yet, soonest day first. */
export function AttentionBoard() {
  const theme = useTheme();
  const client = useQueryClient();
  const [status, setStatus] = useState('all');
  const [tourId, setTourId] = useState('all');
  const [search, setSearch] = useState('');
  const q = useSettled(search.trim());
  const numbers = useQuery({ queryKey: [...KEY, 'counts'], queryFn: Api.getAttentionCounts });
  // Suppliers answer throughout the day.
  useFocusEffect(useCallback(() => {
    const timer = setInterval(() => void client.invalidateQueries({ queryKey: KEY }), 60_000);
    return () => clearInterval(timer);
  }, [client]));

  const counts = numbers.data?.counts ?? {};
  const open = Object.values(counts).reduce((n, v) => n + v, 0);
  const lost = (counts.declined ?? 0) + (counts.expired ?? 0) + (counts.countered ?? 0);
  const filters = { status, tourId, q };
  const hint = FILTERS.find((f) => f.value === status)?.hint;
  return (
    <PagedList
      queryKey={[...KEY, 'list', filters]}
      load={(page, signal) => Api.getAttention(page, filters, signal)}
      gap={space.m}
      header={() => (
        <View style={{ gap: space.m }}>
          {!!numbers.data && (
            <Stats
              items={[
                { label: 'Open requests', value: count(open) },
                { label: 'In the next 7 days', value: count(numbers.data.within7Days) },
                { label: 'Declined, no reply or change proposed', value: count(lost), tone: lost ? 'bad' : 'calm' },
              ]}
            />
          )}
          <SearchField value={search} onChange={setSearch} placeholder="Tour or supplier" />
          <Filters options={FILTERS.map((f) => ({ value: f.value, label: numbers.data ? `${f.label} ${count(f.value === 'all' ? open : counts[f.value])}` : f.label }))} value={status} onChange={setStatus} />
          {!!hint && <Text kind="small" color="muted">{hint}</Text>}
          <Select
            label="Tour"
            options={[{ value: 'all', label: 'All tours' }, ...(numbers.data?.tours ?? []).map((t) => ({ value: t.id, label: t.title, text: t.code ?? undefined }))]}
            value={tourId}
            onChange={setTourId}
          />
        </View>
      )}
      render={(item, previous?: Api.AttentionItem) => (
        <View style={{ gap: space.s }}>
          {item.serviceDate !== previous?.serviceDate && (
            <View style={[styles.row, { paddingTop: space.m }]}>
              {item.daysUntil <= 2 && <TriangleAlert size={20} color={theme.danger} />}
              <Text kind="heading">{whenLabel(item.daysUntil)}</Text>
              <Text kind="small" color="muted" style={{ flex: 1 }}>{dayWithWeekday(item.serviceDate)}</Text>
            </View>
          )}
          <Item item={item} />
        </View>
      )}
      empty={numbers.data && open === 0
        ? <Empty icon={CircleCheck} title="Everything is confirmed" text="Every upcoming hotel, meal, guide and transport request on your published tours is confirmed." />
        : <Empty icon={CircleCheck} title="Nothing matches" text="Try another status, tour or search." />}
    />
  );
}
