import { useQuery } from '@tanstack/react-query';
import { type AdStats, type Advertisement } from '@tourbnt/shared';
import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { type GestureResponderEvent, View } from 'react-native';
import { getAdStats, getAdWhere } from '@/api/work/partners';
import { MultiSelect } from '@/components/form';
import { ListRow } from '@/components/ListRow';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Button, Notice, Pill, SectionTitle, styles } from '@/components/ui';
import { Lines, Stats } from '@/components/work';
import { day, plural } from '@/lib/format';
import { radius, space, useTheme } from '@/theme';
import { ADS } from './keys';
import { adDelivery, dailySeries, grouped } from './logic';
import { useChoices } from './PlaceSelect';

/** Checked, paid, running: where an ad stands. */
export function AdPills({ ad }: { ad: Advertisement }) {
  const delivery = adDelivery(ad);
  const review = { pending: ['To be checked', 'warn'], approved: ['Approved', 'good'], rejected: ['Rejected', 'bad'] } as const;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
      {delivery ? <Pill label={delivery} tone={delivery === 'Live' ? 'good' : delivery === 'Ended' ? 'calm' : 'warn'} /> : <Pill label={review[ad.approvalStatus][0]} tone={review[ad.approvalStatus][1]} />}
      {ad.approvalStatus !== 'rejected' && <Pill label={ad.isPaid ? 'Paid' : 'Not paid'} tone={ad.isPaid ? 'good' : 'warn'} />}
    </View>
  );
}

const DAYS = 30;

/** Views and clicks of one ad. */
export function AdStatsView({ id }: { id: string }) {
  const query = useQuery({ queryKey: [...ADS, 'stats', id], queryFn: () => getAdStats(id) });
  return (
    <View style={{ gap: space.m }}>
      <SectionTitle title="Results" />
      <QueryView query={query}>
        {(s) => (
          <>
            <Stats items={[
              { label: 'Views', value: grouped(s.totalImpressions) },
              { label: 'Clicks', value: grouped(s.totalClicks) },
              { label: 'Clicks per view', value: `${(s.ctr * 100).toFixed(1)}%` },
              s.daysRemaining != null ? { label: 'Days left', value: s.daysRemaining } : { label: 'Runs', value: '–', hint: 'Starts when live' },
            ]} />
            {(!!s.startDate || !!s.endDate) && <Text kind="small" color="muted">Runs from {day(s.startDate) || 'the start'} to {day(s.endDate) || 'no end day'}</Text>}
            {s.billingModel === 'per_view' && s.viewQuota != null && <Quota seen={s.totalImpressions} bought={s.viewQuota} />}
            <Daily stats={s} />
          </>
        )}
      </QueryView>
    </View>
  );
}

function Quota({ seen, bought }: { seen: number; bought: number }) {
  const theme = useTheme();
  return (
    <View style={{ gap: space.xs }}>
      <View style={{ height: 10, borderRadius: radius.full, backgroundColor: theme.sunken, overflow: 'hidden' }}>
        <View style={{ width: `${Math.min((seen / Math.max(bought, 1)) * 100, 100)}%`, height: '100%', backgroundColor: theme.primary }} />
      </View>
      <Text kind="small">{grouped(seen)} of {grouped(bought)} views used, {grouped(Math.max(bought - seen, 0))} left</Text>
    </View>
  );
}

function Daily({ stats }: { stats: AdStats }) {
  const series = dailySeries(stats.daily, DAYS);
  const [at, setAt] = useState(DAYS - 1);
  const [all, setAll] = useState(false);
  const seen = series.filter((d) => d.views || d.clicks);
  if (!seen.length) return <Text kind="small" color="muted">No views in the last {DAYS} days.</Text>;
  const chosen = series[at];
  return (
    <View style={{ gap: space.m }}>
      <View>
        <Text kind="strong">{at === DAYS - 1 ? 'Today' : day(chosen.date)}: {plural(chosen.views, 'view')}, {plural(chosen.clicks, 'click')}</Text>
        <Text kind="small" color="muted">Touch the bars to see another day.</Text>
      </View>
      {/* Two charts, not one: a few clicks would be invisible next to hundreds of views. */}
      <Bars title="Views" values={series.map((d) => d.views)} at={at} onPick={setAt} />
      <Bars title="Clicks" values={series.map((d) => d.clicks)} at={at} onPick={setAt} />
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <Text kind="small" color="muted">{day(series[0].date)}</Text>
        <Text kind="small" color="muted">{day(series[DAYS - 1].date)}</Text>
      </View>
      <Button kind="plain" title={all ? 'Hide the numbers' : 'Show the numbers per day'} onPress={() => setAll(!all)} />
      {all && <Lines rows={[...seen].reverse().map((d) => [day(d.date), `${plural(d.views, 'view')}, ${plural(d.clicks, 'click')}`])} />}
    </View>
  );
}

function Bars({ title, values, at, onPick }: { title: string; values: number[]; at: number; onPick: (index: number) => void }) {
  const theme = useTheme();
  const [width, setWidth] = useState(1);
  const most = Math.max(...values, 1);
  const pick = (e: GestureResponderEvent) => onPick(Math.min(Math.max(Math.floor((e.nativeEvent.locationX / width) * values.length), 0), values.length - 1));
  return (
    <View style={{ gap: space.xs }}>
      <Text kind="small" color="muted">{title} each day, at most {grouped(Math.max(...values))}</Text>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={`${title} in the last ${values.length} days`}
        accessibilityValue={{ text: String(values[at]) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => onPick(Math.min(Math.max(at + (e.nativeEvent.actionName === 'increment' ? 1 : -1), 0), values.length - 1))}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onResponderGrant={pick}
        onResponderMove={pick}
        style={{ height: 72, flexDirection: 'row', alignItems: 'flex-end', gap: 2, borderBottomWidth: 1, borderColor: theme.line }}
      >
        {/* The touch position is measured inside whatever was touched, so only the box itself takes touches. */}
        {values.map((v, i) => (
          <View key={i} pointerEvents="none" style={{ flex: 1, height: v ? Math.max((v / most) * 70, 3) : 0, borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: theme.primary, opacity: i === at ? 1 : 0.45 }} />
        ))}
      </View>
    </View>
  );
}

/** Whether an ad is on the site, and on which pages. */
export function AdWhereView({ id }: { id: string }) {
  const query = useQuery({ queryKey: [...ADS, 'where', id], queryFn: () => getAdWhere(id) });
  return (
    <View style={{ gap: space.m }}>
      <SectionTitle title="Where it shows" />
      <QueryView query={query}>
        {(w) => (
          <>
            {w.serving ? <Notice tone="good">Travellers see it now.</Notice> : (
              <Notice tone="warn">{`Travellers don't see it now:\n${(w.blockers.length ? w.blockers : ['No page matches it yet']).map((b) => `• ${b}`).join('\n')}`}</Notice>
            )}
            <Lines rows={[
              ['Places', w.places.map((p) => `${p.name} (${p.source})`).join('\n') || 'None'],
              ['Tour types', w.tourTypes.map((t) => t.name).join(', ') || 'Any'],
            ]} />
            <View>
              <Text kind="strong">{w.serving ? 'Shows on' : 'Will show on'}</Text>
              {w.surfaces.map((s) => <Text key={s} kind="small">• {s}</Text>)}
            </View>
            {w.tours.length > 0 && (
              <View>
                <Text kind="strong">Tour pages ({w.tourCount})</Text>
                {w.tours.map((t) => <ListRow key={t.id} title={t.title} onPress={() => router.push(`/tour/${t.id}` as Href)} />)}
                {w.tourCount > w.tours.length && <Text kind="small" color="muted">And {w.tourCount - w.tours.length} more</Text>}
              </View>
            )}
          </>
        )}
      </QueryView>
    </View>
  );
}

/** Whose tours an ad goes with. The business's own town is always in. */
export function TargetFields({ home, places, types, onPlaces, onTypes }: { home?: string | null; places: string[]; types: string[]; onPlaces: (ids: string[]) => void; onTypes: (ids: string[]) => void }) {
  const choices = useChoices();
  const town = choices.places.find((p) => p.value === home);
  return (
    <>
      <MultiSelect
        label="Places"
        options={choices.places.filter((p) => p.value !== home)}
        value={places.filter((id) => id !== home)}
        onChange={onPlaces}
        hint={`Tours that go there show your ad.${town ? ` ${town.label}, where you are, is always included.` : ''}`}
      />
      <MultiSelect label="Tour types (optional)" options={choices.types} value={types} onChange={onTypes} placeholder="Any" hint="Choose some to show only with these kinds of tours." />
    </>
  );
}
