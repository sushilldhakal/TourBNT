import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { addIsoDays, longDate } from '@tourbnt/shared';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Pencil, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { getMyBusinesses } from '@/api/work/common';
import { type Channel, deleteUnit, getInventory, getUnits, type InventoryDay, setBlock, type UnitType } from '@/api/work/partners';
import { MonthPicker, NumberField } from '@/components/form';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Button, Card, Empty, Notice, Screen } from '@/components/ui';
import { Lines, useAct } from '@/components/work';
import type { BusinessType } from '@/lib/access';
import { shiftMonth } from '@/lib/departures';
import { today } from '@/lib/format';
import { space, useTheme } from '@/theme';
import { UnitSheet } from './Capacity';
import { useSubmit } from './FormSheet';
import { businessKey, MINE, SUMMARY } from './keys';
import { KINDS } from './logic';

const CHANNELS: { value: Channel; label: string }[] = [
  { value: 'direct', label: 'Direct' }, { value: 'private', label: 'Private' }, { value: 'other', label: 'Other' }, { value: 'maintenance', label: 'Maintenance' },
];

/** One room type, meal or vehicle type: its calendar, and what is taken outside TourBNT on a day. */
export function UnitScreen() {
  const { unit: id, business } = useLocalSearchParams<{ unit: string; business: string }>();
  const units = useQuery({ queryKey: businessKey(business, 'units'), queryFn: () => getUnits(business) });
  const mine = useQuery({ queryKey: MINE, queryFn: getMyBusinesses });
  const unit = units.data?.find((u) => u.id === id);
  const type = mine.data?.find((b) => b.id === business)?.type ?? 'hotel';
  return (
    <>
      <Stack.Screen options={{ title: unit?.name ?? '' }} />
      {unit ? <Calendar unit={unit} business={business} type={type} /> : (
        <Screen><QueryView query={units}>{() => <Empty icon={Trash2} title="Not available any more" />}</QueryView></Screen>
      )}
    </>
  );
}

function Calendar({ unit, business, type }: { unit: UnitType; business: string; type: BusinessType }) {
  const now = today();
  const [month, setMonth] = useState(now.slice(0, 7));
  const [date, setDate] = useState(now);
  const [editing, setEditing] = useState(false);
  const act = useAct(businessKey(business), SUMMARY);
  const inventory = useQuery({
    queryKey: businessKey(business, 'inventory', unit.id, month),
    queryFn: () => getInventory(business, unit.id, `${month}-01`, addIsoDays(`${shiftMonth(month, 1)}-01`, -1)),
    placeholderData: keepPreviousData,
  });
  const days = new Map((inventory.data ?? []).map((d) => [d.date.slice(0, 10), d]));
  const chosen = days.get(date);
  const theme = useTheme();
  const kind = KINDS[type].units!;

  const remove = async () => {
    const done = await act(() => deleteUnit(business, unit.id), { title: `Delete ${unit.name}?`, text: 'Its calendar goes with it. This cannot be undone.', action: 'Delete' });
    if (done) router.back();
  };

  return (
    <Screen onRefresh={inventory.refetch}>
      <Card>
        <Lines rows={[[kind.total, unit.totalUnits], ['Usual time', unit.defaultTime]]} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          <Button kind="soft" icon={Pencil} title="Change" onPress={() => setEditing(true)} />
          <Button kind="danger" icon={Trash2} title="Delete" onPress={() => void remove()} />
        </View>
      </Card>
      <Card>
        <MonthPicker
          value={date}
          min={now}
          onChange={setDate}
          onMonth={(m) => {
            setMonth(m);
            setDate(m === now.slice(0, 7) ? now : `${m}-01`);
          }}
          mark={(d) => {
            const known = d >= now ? days.get(d) : undefined;
            return known && (known.available <= 0 ? 'bad' : known.occupied > 0 ? 'warn' : 'good');
          }}
        />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space.l }}>
          {([['Free', theme.goodSoft], ['Partly taken', theme.warnSoft], ['Full', theme.dangerSoft]] as const).map(([label, color]) => (
            <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
              <View style={{ width: 14, height: 14, borderRadius: 4, backgroundColor: color, borderWidth: 1, borderColor: theme.line }} />
              <Text kind="small">{label}</Text>
            </View>
          ))}
        </View>
      </Card>
      {chosen ? <DayCard key={`${date}-${JSON.stringify(chosen.blockedByChannel)}`} day={chosen} unit={unit} business={business} />
        : date.startsWith(month) && <QueryView query={inventory}>{() => null}</QueryView>}
      {editing && <UnitSheet business={business} type={type} unit={unit} onClose={() => setEditing(false)} />}
    </Screen>
  );
}

function DayCard({ day, unit, business }: { day: InventoryDay; unit: UnitType; business: string }) {
  const [blocked, setBlocked] = useState<Partial<Record<Channel, number | null>>>(day.blockedByChannel);
  const { busy, error, submit } = useSubmit(businessKey(business));
  const changed = CHANNELS.filter((c) => (blocked[c.value] ?? 0) !== (day.blockedByChannel[c.value] ?? 0));
  return (
    <Card style={{ gap: space.m }}>
      <Text kind="heading">{longDate(day.date.slice(0, 10))}</Text>
      <Lines rows={[['Free', <Text key="free" kind="strong" color={day.available > 0 ? 'good' : 'danger'}>{day.available} of {day.total}</Text>], ['Taken', day.occupied], ['Booked by TourBNT', day.reservedByTourBnt]]} />
      <Text kind="strong">Taken outside TourBNT</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.m }}>
        {CHANNELS.map((c) => (
          <View key={c.value} style={{ flexGrow: 1, flexBasis: '40%', minWidth: 0 }}>
            <NumberField whole label={c.label} value={blocked[c.value] === undefined ? 0 : blocked[c.value]} onChange={(n) => setBlocked({ ...blocked, [c.value]: n })} />
          </View>
        ))}
      </View>
      {error && <Notice tone="bad">{error}</Notice>}
      <Button
        title="Save this day"
        busy={busy}
        disabled={!changed.length}
        onPress={() => void submit(async () => {
          for (const c of changed) await setBlock(business, unit.id, day.date.slice(0, 10), c.value, blocked[c.value] ?? 0);
        })}
      />
    </Card>
  );
}
