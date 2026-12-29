import { useQuery } from '@tanstack/react-query';
import { type Href, router } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import {
  addBusyTime, type Capacity, deleteBusyTime, getBusyTimes, getCapacity, getExceptions, getUnits, saveCapacity, saveUnit, setException, type UnitType,
} from '@/api/work/partners';
import { DateField, NumberField, TimeField } from '@/components/form';
import { ListRow } from '@/components/ListRow';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Button, Field, Screen, SectionTitle } from '@/components/ui';
import { useAct } from '@/components/work';
import type { BusinessType } from '@/lib/access';
import { day, plural, today } from '@/lib/format';
import { space } from '@/theme';
import { FormSheet } from './FormSheet';
import { businessKey, SUMMARY } from './keys';
import { KINDS } from './logic';
import type { TabProps } from './Workspace';

const UNIT_PATH: Partial<Record<BusinessType, string>> = { hotel: '/work/hotels', guesthouse: '/work/hotels', restaurant: '/work/restaurants', transport: '/work/logistics' };
type SheetName = 'unit' | 'busy' | 'default' | 'exception';

/** How much a business can take: its rooms, meals or vehicles, a guide's free time, and exceptions for single days. */
export function CapacityTab({ business, head }: TabProps) {
  const { units: kind } = KINDS[business.type];
  const guide = business.type === 'guide';
  const units = useQuery({ queryKey: businessKey(business.id, 'units'), queryFn: () => getUnits(business.id), enabled: !!kind });
  const busy = useQuery({ queryKey: businessKey(business.id, 'busy'), queryFn: () => getBusyTimes(business.id), enabled: guide });
  const capacity = useQuery({ queryKey: businessKey(business.id, 'capacity'), queryFn: () => getCapacity(business.id) });
  const exceptions = useQuery({ queryKey: businessKey(business.id, 'exceptions'), queryFn: () => getExceptions(business.id) });
  const [sheet, setSheet] = useState<SheetName | null>(null);
  const [editing, setEditing] = useState<{ date: string; capacity: number }>();
  const [past, setPast] = useState(false);
  const act = useAct(businessKey(business.id));
  const close = () => setSheet(null);
  const label = guide ? 'guest' : capacity.data?.unitLabel || 'unit';
  const now = today();
  const pastDays = exceptions.data?.filter((e) => e.date < now).length ?? 0;

  return (
    <Screen onRefresh={() => Promise.all([kind && units.refetch(), guide && busy.refetch(), capacity.refetch(), exceptions.refetch()])}>
      {head}
      {kind && (
        <View style={{ gap: space.s }}>
          <SectionTitle title={kind.many} />
          <Text kind="small" color="muted">Operators pick one of these for a tour day. Open one to see its calendar and mark what you sold elsewhere.</Text>
          <QueryView query={units}>
            {(list) => (
              <View>
                {list.map((u) => (
                  <ListRow
                    key={u.id}
                    title={u.name}
                    text={[plural(u.totalUnits, label), u.defaultTime].filter(Boolean).join(' · ')}
                    onPress={() => router.push({ pathname: `${UNIT_PATH[business.type]}/${u.id}`, params: { business: business.id } } as unknown as Href)}
                  />
                ))}
                {!list.length && <Text color="muted">Nothing here yet.</Text>}
              </View>
            )}
          </QueryView>
          <Button kind="soft" icon={Plus} title={`Add a ${kind.one}`} onPress={() => setSheet('unit')} />
        </View>
      )}

      {guide && (
        <View style={{ gap: space.s }}>
          <SectionTitle title="When you can't work" />
          <Text kind="small" color="muted">Operators can ask for any other time, unless you already accepted a tour then.</Text>
          <QueryView query={busy}>
            {(list) => list.length ? (
              <View>
                {list.map((b) => (
                  <ListRow
                    key={b.id}
                    title={day(b.date)}
                    text={[`${b.startTime} – ${b.endTime}`, b.reason].filter(Boolean).join(' · ')}
                    end={<Text kind="label" color="danger">Remove</Text>}
                    onPress={() => void act(() => deleteBusyTime(business.id, b.id), { title: 'Remove this time?', text: `Operators can ask for ${day(b.date)}, ${b.startTime} – ${b.endTime} again.`, action: 'Remove' })}
                  />
                ))}
              </View>
            ) : <Text color="muted">Nothing blocked. You are open for any day.</Text>}
          </QueryView>
          <Button kind="soft" icon={Plus} title="Add a time" onPress={() => setSheet('busy')} />
        </View>
      )}

      <View style={{ gap: space.s }}>
        <SectionTitle title={guide ? 'Largest group' : 'Normal capacity'} action={capacity.data && 'Change'} onAction={() => setSheet('default')} />
        <QueryView query={capacity}>
          {(c) => <Text>{guide && !c.defaultDailyCapacity ? 'No limit' : `${plural(c.defaultDailyCapacity, label)}${guide ? '' : ' a day'}`}</Text>}
        </QueryView>
        <Text kind="small" color="muted">
          {guide ? 'The most you take on one tour. 0 means no limit.' : `Used when an operator links you without picking one of your ${kind?.many.toLowerCase()}.`}
        </Text>
      </View>

      <View style={{ gap: space.s }}>
        <SectionTitle title="Other capacity on a day" />
        <Text kind="small" color="muted">{guide ? "A limit for a single day. For a day off, add a time under \"When you can't work\"." : 'For example 0 on a day that is sold out.'}</Text>
        <QueryView query={exceptions}>
          {(list) => (
            <View>
              {list.filter((e) => past || e.date >= now).map((e) => (
                <ListRow key={e.id} title={day(e.date)} end={<Text kind="strong">{plural(e.capacity, label)}</Text>} onPress={() => { setEditing(e); setSheet('exception'); }} />
              ))}
              {!list.length && <Text color="muted">No exceptions.</Text>}
              {pastDays > 0 && <Button kind="plain" title={past ? 'Hide past days' : `Show ${plural(pastDays, 'past day')}`} onPress={() => setPast(!past)} />}
            </View>
          )}
        </QueryView>
        <Button kind="soft" icon={Plus} title="Add a day" onPress={() => { setEditing(undefined); setSheet('exception'); }} />
      </View>

      {sheet === 'unit' && <UnitSheet business={business.id} type={business.type} onClose={close} />}
      {sheet === 'busy' && <BusySheet business={business.id} onClose={close} />}
      {sheet === 'default' && capacity.data && <DefaultSheet business={business.id} capacity={capacity.data} guide={guide} onClose={close} />}
      {sheet === 'exception' && <ExceptionSheet business={business.id} label={label} exception={editing} onClose={close} />}
    </Screen>
  );
}

/** Adds a room type, meal or vehicle type, or changes one. */
export function UnitSheet({ business, type, unit, onClose }: { business: string; type: BusinessType; unit?: UnitType; onClose: () => void }) {
  const kind = KINDS[type].units!;
  const [name, setName] = useState(unit?.name ?? '');
  const [total, setTotal] = useState<number | null>(unit?.totalUnits ?? null);
  const [time, setTime] = useState(unit?.defaultTime ?? null);
  return (
    <FormSheet
      title={unit ? unit.name : `Add a ${kind.one}`}
      onClose={onClose}
      action={unit ? 'Save' : 'Add'}
      ready={name.trim() !== ''}
      keys={[businessKey(business), SUMMARY]}
      onSubmit={async () => { await saveUnit(business, unit?.id, { name: name.trim(), totalUnits: total ?? 0, ...(kind.timed && { defaultTime: time ?? '' }) }); }}
    >
      <Field label="Name" value={name} onChangeText={setName} placeholder={kind.example} />
      <NumberField whole label={kind.total} value={total} onChange={setTotal} />
      {kind.timed && <TimeField clearable label="Usual time" value={time} onChange={setTime} />}
    </FormSheet>
  );
}

function BusySheet({ business, onClose }: { business: string; onClose: () => void }) {
  const [date, setDate] = useState<string | null>(null);
  const [from, setFrom] = useState<string | null>('00:00');
  const [to, setTo] = useState<string | null>('23:45');
  const [reason, setReason] = useState('');
  const wrong = !!from && !!to && from >= to;
  return (
    <FormSheet
      title="When can't you work?"
      onClose={onClose}
      action="Add"
      ready={!!date && !!from && !!to && !wrong}
      keys={[businessKey(business)]}
      onSubmit={async () => { await addBusyTime(business, { date: date!, startTime: from!, endTime: to!, reason: reason.trim() || undefined }); }}
    >
      <DateField label="Day" value={date} min={today()} onChange={setDate} />
      <View style={{ flexDirection: 'row', gap: space.m }}>
        <View style={{ flex: 1 }}><TimeField label="From" value={from} onChange={setFrom} /></View>
        <View style={{ flex: 1 }}><TimeField label="To" value={to} onChange={setTo} error={wrong ? 'Must be later' : null} /></View>
      </View>
      <Field label="Reason (optional)" value={reason} onChangeText={setReason} placeholder="Day off" hint="Only you see this." />
    </FormSheet>
  );
}

function DefaultSheet({ business, capacity, guide, onClose }: { business: string; capacity: Capacity; guide: boolean; onClose: () => void }) {
  const [label, setLabel] = useState(capacity.unitLabel);
  const [amount, setAmount] = useState<number | null>(capacity.defaultDailyCapacity);
  return (
    <FormSheet
      title={guide ? 'Largest group' : 'Normal capacity'}
      onClose={onClose}
      action="Save"
      keys={[businessKey(business)]}
      onSubmit={async () => { await saveCapacity(business, { unitLabel: label.trim(), defaultDailyCapacity: amount ?? 0 }); }}
    >
      <NumberField whole label={guide ? 'Most people in one group' : 'How many a day'} value={amount} onChange={setAmount} hint={guide ? '0 means no limit' : undefined} />
      {!guide && <Field label="What you count" value={label} onChangeText={setLabel} placeholder="room, seat or vehicle" autoCapitalize="none" />}
    </FormSheet>
  );
}

function ExceptionSheet({ business, label, exception, onClose }: { business: string; label: string; exception?: { date: string; capacity: number }; onClose: () => void }) {
  const [date, setDate] = useState<string | null>(exception?.date ?? null);
  const [amount, setAmount] = useState<number | null>(exception?.capacity ?? null);
  return (
    <FormSheet
      title="Capacity on one day"
      onClose={onClose}
      action="Save"
      ready={!!date && amount !== null}
      keys={[businessKey(business)]}
      onSubmit={async () => { await setException(business, date!, amount!); }}
    >
      <DateField label="Day" value={date} min={today()} disabled={!!exception} onChange={setDate} />
      <NumberField whole label={`Number of ${label}s that day`} value={amount} onChange={setAmount} hint="0 means you take nobody." />
    </FormSheet>
  );
}
