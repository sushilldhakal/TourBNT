import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { EpgDay, EpgDeparture, EpgProjection } from '@tourbnt/shared';
import { Stack, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { ApiError } from '@/api/client';
import { getTimeline } from '@/api/work/operations';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Card, Screen, SectionTitle, styles } from '@/components/ui';
import { workScreen } from '@/components/work';
import { OPERATIONS } from '@/features/operations/AttentionBoard';
import { DayEditor } from '@/features/operations/DayEditor';
import { fullDay, type OnDay, serviceDetail } from '@/features/operations/logic';
import { RequestPill, roleOf } from '@/features/operations/parts';
import { departureName } from '@/features/operations/TripCards';
import { plural, today } from '@/lib/format';
import { useSession } from '@/store/session';
import { useTheme } from '@/theme';

function Heading({ row, day }: OnDay) {
  return (
    <View>
      <Text kind="label" color="muted">{fullDay(day.date)}</Text>
      <Text kind="title">{day.destination || day.title || `Day ${day.dayNumber}`}</Text>
      <Text color="muted">{row.title}</Text>
      <Text kind="small" color="muted">{departureName(row)}</Text>
      <Text kind="small" color="muted">Day {day.dayNumber} of {row.totalDays}, {plural(row.guestCount, 'guest')} in the group</Text>
    </View>
  );
}

function MyDay({ row, day }: OnDay) {
  const theme = useTheme();
  const services = day.services ?? [];
  return (
    <Screen>
      <Heading row={row} day={day} />
      <SectionTitle title="Your services this day" />
      {!services.length && <Text color="muted">Nothing is asked of your business on this day.</Text>}
      {services.map((s) => {
        const role = roleOf(s.role);
        return (
          <Card key={s.requestId}>
            <View style={styles.row}>
              <role.icon size={20} color={theme.primary} />
              <Text kind="strong" style={{ flex: 1 }}>{s.partnerName || role.label}</Text>
            </View>
            <Text>{serviceDetail(s) || 'No details yet'}</Text>
            <RequestPill mine status={s.status} />
          </Card>
        );
      })}
    </Screen>
  );
}

const find = (departures: EpgDeparture[], id: string, date: string): OnDay | undefined => {
  const row = departures.find((d) => d.id === id);
  const day: EpgDay | undefined = row?.days.find((d) => d.date === date);
  return row && day && { row, day };
};

/** One day of one departure. Operators change its place and suppliers; a business sees what it was asked for. */
function DayScreen() {
  const { departure = '', date = '', scope } = useLocalSearchParams<{ departure: string; date: string; scope?: string }>();
  const client = useQueryClient();
  const { user } = useSession();
  const partner = scope === 'partner' || !['admin', 'seller'].includes(user?.roles ?? '');
  const query = useQuery({
    queryKey: [...OPERATIONS, 'timeline-day', partner, departure, date],
    queryFn: async () => {
      const { departures } = await getTimeline({ from: date, to: date, today: today(), scope: partner ? 'partner' : 'all' });
      const found = find(departures, departure, date);
      if (!found) throw new ApiError('This departure no longer runs on this day.', 404);
      return found;
    },
    // The timeline has it already.
    placeholderData: () => client.getQueriesData<EpgProjection>({ queryKey: [...OPERATIONS, 'timeline'] })
      .filter(([, data]) => data?.scope === (partner ? 'partner' : 'all')).map(([, data]) => find(data!.departures, departure, date)).find(Boolean),
  });
  return (
    <QueryView query={query}>
      {(found) => (
        <>
          <Stack.Screen options={{ title: `Day ${found.day.dayNumber}` }} />
          {partner ? <MyDay {...found} /> : <DayEditor {...found} heading={<Heading {...found} />} />}
        </>
      )}
    </QueryView>
  );
}

export default workScreen('/work/operations/timeline', 'Day', DayScreen);
