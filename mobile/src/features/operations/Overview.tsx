import { useQuery } from '@tanstack/react-query';
import { ListChecks } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { View } from 'react-native';
import * as Api from '@/api/work/operations';
import { Filters, SearchField, Select, useSettled } from '@/components/form';
import { PagedList } from '@/components/PagedList';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Card, Empty, Screen, SectionTitle, styles } from '@/components/ui';
import { Lines, Stats } from '@/components/work';
import { count, money, moment, plural, words } from '@/lib/format';
import { space, useTheme } from '@/theme';
import { OPERATIONS } from './AttentionBoard';
import { askLabel, counterLabel, dayWithWeekday, readMoment, timeLeft } from './logic';
import { RequestPill, requestStatus, ROLE, roleOf } from './parts';

// The admin's view across every trip and supplier.

export function Overview({ onOpen }: { onOpen: (tab: 'requests' | 'trips' | 'suppliers') => void }) {
  const theme = useTheme();
  const query = useQuery({ queryKey: [...OPERATIONS, 'summary'], queryFn: Api.getOperationsSummary });
  return (
    <QueryView query={query}>
      {({ activeTrips, partnerCounts: p, alerts: a }) => {
        const alerts: [number, string, 'danger' | 'warn' | 'good'][] = [
          [a.missingConfirmations, 'supplier confirmations missing', 'danger'],
          [a.hotelUnavailable, 'hotel requests declined or expired', 'warn'],
          [a.transportMissing, 'transport requests declined or expired', 'warn'],
          [a.guidesCancelled, 'guides declined', 'danger'],
          [a.bookingsConfirmed, 'bookings confirmed', 'good'],
        ];
        return (
          <Screen onRefresh={query.refetch}>
            <Stats items={[
              { label: 'Active trips', value: count(activeTrips), onPress: () => onOpen('trips') },
              { label: 'Hotels', value: count(p.hotels), onPress: () => onOpen('suppliers') },
              { label: 'Restaurants', value: count(p.restaurants) },
              { label: 'Guides', value: count(p.guides) },
              { label: 'Vehicles', value: count(p.vehicles) },
            ]} />
            <Card style={{ gap: space.m }}>
              <SectionTitle title="Alerts" action="See requests" onAction={() => onOpen('requests')} />
              {alerts.map(([n, text, color]) => (
                <View key={text} accessible style={[styles.row, { alignItems: 'baseline', borderTopWidth: 1, borderColor: theme.line, paddingTop: space.s }]}>
                  <Text kind="heading" color={n ? color : 'muted'} style={{ minWidth: 52, fontVariant: ['tabular-nums'] }}>{count(n)}</Text>
                  <Text style={{ flex: 1 }}>{text}</Text>
                </View>
              ))}
            </Card>
          </Screen>
        );
      }}
    </QueryView>
  );
}

const nothing = (title: string) => <Empty icon={ListChecks} title={title} text="Try other filters or another search." />;
const Header = ({ children }: { children: ReactNode }) => <View style={{ gap: space.m }}>{children}</View>;

function deadline(r: Api.OverviewRequest): string | null {
  if (r.status === 'pending' && r.respondByAt) return `Reply by ${moment(readMoment(r.respondByAt))}`;
  if (r.status === 'held' && r.holdExpiresAt) {
    const left = timeLeft(r.holdExpiresAt);
    return left ? `Hold ends in ${left}` : 'The hold has ended';
  }
  if (r.status === 'countered') return `Proposed instead: ${counterLabel(r)}`;
  if (r.status === 'expired') return 'No reply before the deadline';
  return r.responseNotes;
}

const STATUSES = ['pending', 'held', 'confirmed', 'countered', 'declined', 'expired'];

export function Requests() {
  const [status, setStatus] = useState('all');
  const [role, setRole] = useState('all');
  const [search, setSearch] = useState('');
  const q = useSettled(search.trim());
  const counts = useQuery({ queryKey: [...OPERATIONS, 'requests', 'counts'], queryFn: Api.getRequestCounts });
  const filters = { status, role, q };
  return (
    <PagedList
      queryKey={[...OPERATIONS, 'requests', 'list', filters]}
      load={(page, signal) => Api.getRequests(page, filters, signal)}
      gap={space.m}
      header={() => (
        <Header>
          <SearchField value={search} onChange={setSearch} placeholder="Tour or supplier" />
          <Filters options={[{ value: 'all', label: 'All' }, ...STATUSES.map((s) => ({ value: s, label: counts.data ? `${requestStatus(s).asked} ${count(counts.data[s])}` : requestStatus(s).asked }))]} value={status} onChange={setStatus} />
          <Select label="Service" options={[{ value: 'all', label: 'All services' }, ...Object.entries(ROLE).map(([value, r]) => ({ value, label: r.label }))]} value={role} onChange={setRole} />
        </Header>
      )}
      render={(r) => {
        const note = deadline(r);
        return (
          <Card>
            <Text kind="label" color="muted">{dayWithWeekday(r.serviceDate)}{r.serviceTime ? `, ${r.serviceTime}` : ''}</Text>
            <View>
              <Text kind="strong">{r.partnerName}</Text>
              <Text kind="small" color="muted">{words(r.partnerType)}</Text>
            </View>
            <Text kind="small">{[roleOf(r.role).label, askLabel({ ...r, serviceTime: null })].filter(Boolean).join(': ')}{r.capacityConfirmed != null ? `, ${r.capacityConfirmed} confirmed` : ''}</Text>
            <Text kind="small" color="muted">{r.tourTitle}{r.tourCode ? ` (${r.tourCode})` : ''}</Text>
            <RequestPill status={r.status} />
            {!!note && <Text kind="small" color="muted">{note}</Text>}
          </Card>
        );
      }}
      empty={nothing('No supplier requests')}
    />
  );
}

export function Trips() {
  const theme = useTheme();
  const [search, setSearch] = useState('');
  const q = useSettled(search.trim());
  return (
    <PagedList
      queryKey={[...OPERATIONS, 'trips', q]}
      load={(page, signal) => Api.getTrips(page, q, signal)}
      gap={space.m}
      header={() => <SearchField value={search} onChange={setSearch} placeholder="Trip or code" />}
      render={(t) => {
        const share = t.requestsTotal ? t.requestsConfirmed / t.requestsTotal : 0;
        return (
          <Card>
            <Text kind="label" color="muted">{dayWithWeekday(t.departure)}</Text>
            <View>
              <Text kind="strong">{t.title}</Text>
              <Text kind="small" color="muted">{[t.code, t.destination].filter(Boolean).join(', ')}</Text>
            </View>
            <Lines rows={[
              ['Bookings', `${count(t.bookings)} (${count(t.confirmedBookings)} confirmed)`],
              ['Travellers', count(t.pax)],
              ['Revenue', money(Math.round(t.revenue))],
            ]} />
            {t.requestsTotal === 0 ? <Text kind="small" color="muted">No suppliers linked</Text> : (
              <View style={{ gap: space.xs }}>
                <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.sunken, overflow: 'hidden' }}>
                  <View style={{ height: 6, width: `${Math.round(share * 100)}%`, backgroundColor: share === 1 ? theme.good : share >= 0.6 ? theme.star : theme.danger }} />
                </View>
                <Text kind="small" color="muted">
                  {t.requestsConfirmed} of {plural(t.requestsTotal, 'supplier request')} confirmed
                  {t.requestsProblem > 0 && <Text kind="label" color="danger">, {plural(t.requestsProblem, 'problem')}</Text>}
                </Text>
              </View>
            )}
          </Card>
        );
      }}
      empty={nothing('No upcoming trips')}
    />
  );
}

const TYPES = [['all', 'All'], ['hotel', 'Hotels'], ['guesthouse', 'Guesthouses'], ['restaurant', 'Restaurants'], ['guide', 'Guides'], ['transport', 'Transport']];

export function Suppliers() {
  const [type, setType] = useState('all');
  const [search, setSearch] = useState('');
  const q = useSettled(search.trim());
  const counts = useQuery({ queryKey: [...OPERATIONS, 'suppliers', 'counts'], queryFn: Api.getSupplierCounts });
  const filters = { type, q };
  return (
    <PagedList
      queryKey={[...OPERATIONS, 'suppliers', 'list', filters]}
      load={(page, signal) => Api.getSuppliers(page, filters, signal)}
      gap={space.m}
      header={() => (
        <Header>
          <SearchField value={search} onChange={setSearch} placeholder="Supplier" />
          <Filters options={TYPES.map(([value, label]) => ({ value, label: counts.data && value !== 'all' ? `${label} ${count(counts.data[value])}` : label }))} value={type} onChange={setType} />
        </Header>
      )}
      render={(s) => (
        <Card>
          <View>
            <Text kind="strong">{s.name}</Text>
            <Text kind="small" color="muted">{[words(s.type), s.city].filter(Boolean).join(', ')}</Text>
            {!!s.email && <Text kind="small" color="muted" selectable>{s.email}</Text>}
          </View>
          <Lines rows={[
            ['Inventory', s.totalUnits ? plural(s.totalUnits, s.unitLabel) : null],
            ['Open requests', count(s.openRequests)],
            ['Confirmed', count(s.confirmedRequests)],
            ['Declined or expired', s.problemRequests ? <Text key="n" kind="label" color="danger">{count(s.problemRequests)}</Text> : '0'],
          ]} />
        </Card>
      )}
      empty={nothing('No suppliers found')}
    />
  );
}
