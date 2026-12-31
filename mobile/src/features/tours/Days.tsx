import { useQuery } from '@tanstack/react-query';
import { CalendarDays, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { findSuppliers } from '@/api/work/operations';
import { getUnitTypes } from '@/api/work/tours';
import { DocEditor } from '@/components/DocEditor';
import { NumberField, SearchField, Select, TimeField, useSettled } from '@/components/form';
import { ListRow } from '@/components/ListRow';
import { Sheet } from '@/components/Sheet';
import { Text } from '@/components/Text';
import { Button, Card, Empty, Field, Notice, Pill, SectionTitle, styles } from '@/components/ui';
import { ROLE } from '@/features/operations/parts';
import { confirm } from '@/lib/dialog';
import { words } from '@/lib/format';
import { space, useTheme } from '@/theme';
import { KEY, OrderTools, type PartProps, replaceAt } from './shared';
import { type FormDay, type FormPartner, newDay, renumber } from './tourForm';

const ROLES = [
  { role: 'transport', label: 'Transport', any: 'any free transport provider', open: 'Open for any transport provider', quantity: 'Seats', kind: 'Private jeep', example: 'ABC Travels, car to Pokhara' },
  { role: 'accommodation', label: 'Hotel or guesthouse', any: 'any free hotel or guesthouse', open: 'Open for any hotel or guesthouse', quantity: 'Rooms', kind: 'Deluxe room', example: 'Hotel Everest View' },
  { role: 'guide', label: 'Guide', any: 'any free guide', open: 'Open for any guide', quantity: null, kind: '', example: 'Gandruk Trekking Guide' },
  { role: 'meals', label: 'Restaurant', any: 'any free restaurant', open: 'Open for any restaurant', quantity: 'Covers', kind: 'Set dinner', example: 'Local Kitchen Restaurant' },
] as const;
type RoleInfo = (typeof ROLES)[number];

/** A business on TourBnT, a plain name, or open for anyone who is free. */
function PickSupplier({ info, onPick, onClose }: { info: RoleInfo; onPick: (partner: Pick<FormPartner, 'name' | 'businessPartnerId' | 'openForAll'>) => void; onClose: () => void }) {
  const theme = useTheme();
  const [text, setText] = useState('');
  const q = useSettled(text.trim());
  const found = useQuery({ queryKey: [...KEY, 'choices', 'businesses', info.role, q], queryFn: () => findSuppliers(info.role, undefined, q), gcTime: 0 });
  return (
    <Sheet open onClose={onClose} title={info.label}>
      <SearchField value={text} onChange={setText} placeholder={`Search, or type a name: ${info.example}`} />
      {!text.trim() && <Button kind="soft" title={`Leave open for ${info.any}`} onPress={() => onPick({ name: info.open, openForAll: true })} />}
      {!text.trim() && <Text kind="small" color="muted">Those who are free on a departure date can apply, and you choose one.</Text>}
      {!!text.trim() && <Button kind="soft" title={`Use “${text.trim()}” as a plain name`} onPress={() => onPick({ name: text.trim() })} />}
      {found.isPending && <ActivityIndicator color={theme.primary} />}
      {found.isError && <Notice tone="bad">{found.error.message}</Notice>}
      <View>
        {found.data?.map((b) => (
          <ListRow
            key={b.id}
            title={b.name}
            text={[words(b.type), b.address?.city].filter(Boolean).join(', ')}
            end={b.averageRating > 0 ? <Text kind="small" color="muted">★ {b.averageRating.toFixed(1)}</Text> : <View />}
            onPress={() => onPick({ businessPartnerId: b.id, name: b.name })}
          />
        ))}
        {found.data?.length === 0 && <Text color="muted">No business on TourBnT matches “{q}”.</Text>}
      </View>
    </Sheet>
  );
}

function Partner({ partner, info, onChange, onSwap, onRemove }: { partner: FormPartner; info: RoleInfo; onChange: (next: FormPartner) => void; onSwap: () => void; onRemove: () => void }) {
  const units = useQuery({ queryKey: [...KEY, 'choices', 'units', partner.businessPartnerId], queryFn: () => getUnitTypes(partner.businessPartnerId!), enabled: !!partner.businessPartnerId && !!info.quantity });
  const linked = !!partner.businessPartnerId;
  return (
    <View style={{ gap: space.m }}>
      <View style={[styles.row, { flexWrap: 'wrap' }]}>
        <Text kind="strong" style={{ flexShrink: 1 }}>{partner.name}</Text>
        <Pill tone={linked ? 'good' : partner.openForAll ? 'warn' : 'calm'} label={linked ? 'On TourBnT' : partner.openForAll ? 'Taking applications' : 'Name only'} />
      </View>
      {!linked && !partner.openForAll && <Text kind="small" color="muted">Travellers see this name without a link, and no request is sent.</Text>}
      {info.role === 'meals' && <TimeField clearable label="Sitting time" value={partner.time} onChange={(time) => onChange({ ...partner, time: time ?? undefined })} hint={linked ? `Tells ${partner.name} when to expect the group.` : undefined} />}
      {info.role === 'guide' && (
        <View style={[styles.row, { alignItems: 'flex-start' }]}>
          <View style={{ flex: 1 }}><TimeField clearable label="From" value={partner.time} onChange={(time) => onChange({ ...partner, time: time ?? undefined })} /></View>
          <View style={{ flex: 1 }}><TimeField clearable label="To" value={partner.endTime} onChange={(time) => onChange({ ...partner, endTime: time ?? undefined })} /></View>
        </View>
      )}
      {!!info.quantity && <NumberField whole label={info.quantity} value={partner.unitsRequested} onChange={(n) => onChange({ ...partner, unitsRequested: n ?? undefined })} hint="Leave empty to ask for the whole group." />}
      {!!info.quantity && (units.data?.length ? (
        <Select
          label="Kind"
          options={units.data.map((u) => ({ value: u.id, label: u.name, text: `${u.totalUnits} in total` }))}
          value={partner.unitTypeId}
          onChange={(id) => {
            const unit = units.data.find((u) => u.id === id)!;
            // A restaurant's sitting has its own time; one that was chosen already stays.
            onChange({ ...partner, unitTypeId: id, unitType: unit.name, time: info.role === 'meals' && unit.defaultTime && !partner.time ? unit.defaultTime : partner.time });
          }}
        />
      ) : <Field label="Kind (optional)" value={partner.unitType ?? ''} onChangeText={(unitType) => onChange({ ...partner, unitType: unitType || undefined, unitTypeId: undefined })} placeholder={info.kind} />)}
      <View style={[styles.row, { flexWrap: 'wrap' }]}>
        <Button kind="soft" title="Change" onPress={onSwap} />
        <Button kind="plain" title="Remove" onPress={onRemove} />
      </View>
    </View>
  );
}

function DayForm({ day, onChange, onRemove }: { day: FormDay; onChange: (next: FormDay) => void; onRemove: () => void }) {
  const theme = useTheme();
  /** What is being chosen: a new supplier for a role, or another one in place of `index`. */
  const [picking, setPicking] = useState<{ info: RoleInfo; index?: number } | null>(null);
  const setPartners = (partners: FormPartner[]) => onChange({ ...day, partners });
  return (
    <>
      <Field label="Day label" value={day.day} onChangeText={(v) => onChange({ ...day, day: v })} placeholder="Day 1" />
      <Field label="Title" value={day.title} onChangeText={(v) => onChange({ ...day, title: v })} placeholder="Arrival and city tour" />
      <Field label="What happens" multiline value={day.description} onChangeText={(v) => onChange({ ...day, description: v })} placeholder="Describe the day" />
      <Field label="Place" value={day.destination} onChangeText={(v) => onChange({ ...day, destination: v })} placeholder="Pokhara" hint="Puts the day on the route map. Leave it empty if the group stays where it was." />
      <SectionTitle title="Suppliers for this day" />
      <Text color="muted">Name who does what, or leave it open so any of them who are free can apply.</Text>
      {ROLES.map((info) => {
        const Icon = ROLE[info.role].icon;
        const mine = day.partners.flatMap((p, index) => (p.role === info.role ? [{ p, index }] : []));
        return (
          <Card key={info.role} style={{ gap: space.m }}>
            <View style={styles.row}>
              <Icon size={20} color={theme.primary} />
              <Text kind="heading" style={{ flex: 1 }}>{info.label}</Text>
            </View>
            {mine.map(({ p, index }) => (
              <Partner
                key={`${p.businessPartnerId ?? p.name}-${index}`}
                partner={p}
                info={info}
                onChange={(next) => setPartners(replaceAt(day.partners, index, next))}
                onSwap={() => setPicking({ info, index })}
                onRemove={() => setPartners(day.partners.filter((_, i) => i !== index))}
              />
            ))}
            {!mine.length && <Text kind="small" color="muted">None for this day.</Text>}
            <Button kind="soft" icon={Plus} title={mine.length ? 'Add another' : 'Add'} onPress={() => setPicking({ info })} />
          </Card>
        );
      })}
      <Button kind="danger" title="Remove this day" onPress={onRemove} />
      {!!picking && (
        <PickSupplier
          info={picking.info}
          onClose={() => setPicking(null)}
          onPick={(picked) => {
            const { info, index } = picking;
            setPicking(null);
            if (index === undefined) return setPartners([...day.partners, { role: info.role, ...picked }]);
            // The times and number asked for stay; a room type belongs to the business it was chosen from.
            const { time, endTime, unitsRequested, notes } = day.partners[index];
            setPartners(replaceAt(day.partners, index, { role: info.role, ...picked, time, endTime, unitsRequested, notes }));
          }}
        />
      )}
    </>
  );
}

export function Days({ form, set, open, sub, close }: PartProps & { sub?: string; close: () => void }) {
  const days = form.itinerary;
  const index = days.findIndex((d) => d.id === sub);
  if (index >= 0) {
    return (
      <DayForm
        key={sub}
        day={days[index]}
        onChange={(day) => set('itinerary', (now) => now.map((d) => (d.id === sub ? day : d)))}
        onRemove={async () => {
          if (!(await confirm(`Remove ${days[index].day || `day ${index + 1}`}?`, 'Its suppliers and their requests go with it once you save.', 'Remove'))) return;
          close();
          set('itinerary', (now) => renumber(now, now.filter((d) => d.id !== sub)));
        }}
      />
    );
  }
  return (
    <>
      <SectionTitle title="Day by day" />
      <Card>
        {days.map((d, i) => (
          <ListRow
            key={d.id}
            title={`${d.day || `Day ${i + 1}`}${d.title ? `: ${d.title}` : ''}`}
            text={[d.destination, d.partners.map((p) => p.name).join(', ')].filter(Boolean).join(' · ') || 'No place or suppliers yet'}
            action={<OrderTools list={days} index={i} name={d.day || `day ${i + 1}`} onChange={(list) => set('itinerary', renumber(days, list))} ask="Its suppliers and their requests go with it once you save." />}
            onPress={() => open(d.id)}
          />
        ))}
        {!days.length && <Empty icon={CalendarDays} title="No days yet" text="Add the first day of the trip." />}
        <Button
          kind="soft"
          icon={Plus}
          title="Add a day"
          onPress={() => {
            const day = newDay(days.length);
            set('itinerary', (now) => [...now, day]);
            open(day.id);
          }}
        />
      </Card>
      <DocEditor label="Route overview" value={form.outline} onChange={(v) => set('outline', v)} placeholder="Kathmandu, Pokhara, Annapurna Base Camp" hint="A short summary above the days." />
    </>
  );
}
