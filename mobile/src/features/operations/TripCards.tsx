import type { EpgDay, EpgDeparture, EpgOperationalStatus, TransportKind } from '@tourbnt/shared';
import { type Href, router } from 'expo-router';
import { BedDouble, Binoculars, Bus, Car, ChevronDown, ChevronRight, ChevronUp, Footprints, type LucideIcon, Plane, Ship, TriangleAlert, UserRound } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/Text';
import { Card, Pill, styles, type Tone } from '@/components/ui';
import { day, dayRange, plural, today } from '@/lib/format';
import { space, TOUCH, useTheme } from '@/theme';
import { dayWithWeekday, issueText, type OnDay, progress, serviceDetail } from './logic';
import { IconLine, openTour, RequestPill, roleOf } from './parts';

const STATUS: Record<EpgOperationalStatus, [string, Tone]> = {
  running: ['Running', 'good'], upcoming: ['Upcoming', 'calm'], completed: ['Completed', 'calm'], cancelled: ['Cancelled', 'bad'], delayed: ['Delayed', 'warn'], attention: ['Attention', 'bad'],
};
const MOVES: Record<TransportKind, LucideIcon> = { flight: Plane, boat: Ship, trek: Footprints, safari: Binoculars, road: Car };

const openDay = (row: EpgDeparture, d: EpgDay, partner: boolean) =>
  router.push(`/work/operations/timeline/day?departure=${encodeURIComponent(row.id)}&date=${d.date}${partner ? '&scope=partner' : ''}` as Href);

export const departureName = (row: EpgDeparture) => [row.code, row.departureLabel !== row.code && row.departureLabel].filter(Boolean).join(', ');
const guests = (row: EpgDeparture) => (row.capacity != null ? `${row.guestCount} of ${plural(row.capacity, 'place')} booked` : plural(row.guestCount, 'guest'));

export function DayPlan({ day: d }: { day: EpgDay }) {
  const move = d.vehicle || d.transport || d.activity;
  const Move = d.transportKind === 'road' && /bus|coach/i.test(move ?? '') ? Bus : d.transportKind ? MOVES[d.transportKind] : Footprints;
  return (
    <>
      {!!d.accommodation && <IconLine icon={BedDouble}>{d.accommodation}</IconLine>}
      {!!d.guide && <IconLine icon={UserRound}>{d.guide}</IconLine>}
      {!!move && <IconLine icon={Move}>{move}</IconLine>}
    </>
  );
}

/** What this business was asked for on a day. */
function Services({ day: d }: { day: EpgDay }) {
  if (!d.services?.length) return <Text kind="small" color="muted">Nothing is asked of you this day.</Text>;
  return d.services.map((s) => (
    <View key={s.requestId} style={{ gap: space.xs }}>
      <IconLine icon={roleOf(s.role).icon}>{[s.partnerName || roleOf(s.role).label, serviceDetail(s)].filter(Boolean).join(': ')}</IconLine>
      <RequestPill mine status={s.status} />
    </View>
  ));
}

function Issues({ day: d }: { day: EpgDay }) {
  return (d.issues ?? []).map((issue, i) => <IconLine key={i} icon={TriangleAlert} tone={issue.status === 'declined' || issue.status === 'expired' ? 'danger' : 'warn'}>{issueText(issue)}</IconLine>);
}

/** One trip on the chosen day. */
export function OnDayCard({ row, day: d, partner }: OnDay & { partner: boolean }) {
  const theme = useTheme();
  const edge = row.cancelled ? 'Cancelled' : d.dayNumber === 1 ? 'Starts' : d.dayNumber === row.totalDays ? 'Ends' : null;
  return (
    <Pressable accessibilityRole="button" onPress={() => openDay(row, d, partner)} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
      <Card style={{ gap: space.s, opacity: row.cancelled ? 0.7 : 1 }}>
        <View style={styles.row}>
          <Text kind="label" color="muted" style={{ flex: 1 }}>Day {d.dayNumber} of {row.totalDays}</Text>
          {!!edge && <Pill tone={row.cancelled ? 'bad' : 'good'} label={edge} />}
          <ChevronRight size={20} color={theme.muted} />
        </View>
        <View>
          <Text kind="strong">{d.destination || d.title || 'No place set'}</Text>
          <Text kind="small" color="muted">{row.title}</Text>
          <Text kind="small" color="muted">{departureName(row)}</Text>
          <Text kind="small" color="muted">{partner ? `${plural(row.guestCount, 'guest')} in the group` : guests(row)}</Text>
        </View>
        {partner ? <Services day={d} /> : <><DayPlan day={d} /><Issues day={d} /></>}
      </Card>
    </Pressable>
  );
}

function DayRow({ row, day: d, partner }: OnDay & { partner: boolean }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={() => openDay(row, d, partner)} style={({ pressed }) => ({ minHeight: TOUCH, paddingVertical: space.s, gap: space.xs, borderTopWidth: 1, borderColor: theme.line, opacity: pressed ? 0.6 : 1 })}>
      <View style={styles.row}>
        <Text kind="label" color={d.date === today() ? 'primary' : 'muted'} style={{ flex: 1 }}>{d.date === today() ? 'Today' : dayWithWeekday(d.date, false)}, day {d.dayNumber}</Text>
        <ChevronRight size={18} color={theme.muted} />
      </View>
      <Text>{d.destination || d.title || 'No place set'}</Text>
      {partner ? <Services day={d} /> : <Issues day={d} />}
    </Pressable>
  );
}

/** One departure with its days in the window. A business sees only the days it is needed. */
export function TripCard({ row, partner }: { row: EpgDeparture; partner: boolean }) {
  const theme = useTheme();
  const now = today();
  const [open, setOpen] = useState(partner);
  const [label, tone] = STATUS[row.status];
  const days = partner ? row.days.filter((d) => d.services?.length) : row.days;
  // What is still to come first.
  const shown = [...days.filter((d) => d.date >= now), ...days.filter((d) => d.date < now)];
  const stop = row.todayStop ?? row.nextStop;
  const needed = days.filter((d) => d.date === now).flatMap((d) => d.services ?? []).length;
  const Arrow = open ? ChevronUp : ChevronDown;
  return (
    <Card style={{ gap: space.m }}>
      <View style={{ gap: space.xs }}>
        <Text kind="strong">{row.title}</Text>
        <Text kind="small" color="muted">{departureName(row)}</Text>
        <Text kind="small">{dayRange(row.startDate, row.endDate)}, {partner ? `${plural(row.guestCount, 'guest')} in the group` : guests(row)}</Text>
      </View>
      <View style={[styles.row, { flexWrap: 'wrap' }]}>
        <Pill tone={tone} label={label} />
        <Text kind="small" color="muted" style={{ flexShrink: 1 }}>{progress(row, now)}</Text>
      </View>
      {partner ? needed > 0 && <Text kind="label">{plural(needed, 'service')} today</Text> : (
        <>
          {!!stop?.destination && <Text kind="small">{row.todayStop ? 'Now in' : 'First stop'}: {stop.destination}</Text>}
          {!!row.todayStop && !!row.nextStop && <Text kind="small" color="muted">Next: {row.nextStop.destination || row.nextStop.title}</Text>}
          {!!row.guideName && <IconLine icon={UserRound}>{row.guideName}</IconLine>}
        </>
      )}
      {row.issues.map((issue) => <IconLine key={issue} icon={TriangleAlert} tone={row.needsAttention ? 'danger' : 'warn'}>{issue}</IconLine>)}
      <View>
        {days.length > 0 ? (
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={[styles.row, { minHeight: TOUCH }]}>
            <Text kind="label" color="primary" style={{ flex: 1 }}>{plural(days.length, partner ? 'day with your services' : 'day', partner ? 'days with your services' : undefined)} in these dates</Text>
            <Arrow size={20} color={theme.primary} />
          </Pressable>
        ) : <Text kind="small" color="muted">None of your services fall in these dates.</Text>}
        {open && shown.map((d) => <DayRow key={d.date} row={row} day={d} partner={partner} />)}
        {!partner && (
          <Pressable accessibilityRole="button" onPress={() => openTour(row.tourId)} style={[styles.row, { minHeight: TOUCH, borderTopWidth: 1, borderColor: theme.line }]}>
            <Text kind="label" color="primary" style={{ flex: 1 }}>Open the tour</Text>
            <ChevronRight size={20} color={theme.primary} />
          </Pressable>
        )}
      </View>
    </Card>
  );
}

export const shortRange = (from: string, to: string) => `${day(from, false)} – ${day(to, false)}`;
