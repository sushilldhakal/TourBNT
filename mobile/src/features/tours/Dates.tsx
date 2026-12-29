import { CalendarDays } from 'lucide-react-native';
import { DateField, NumberField, Select, Toggle } from '@/components/form';
import { ListRow } from '@/components/ListRow';
import { Text } from '@/components/Text';
import { Button, Card, Empty, Field, SectionTitle } from '@/components/ui';
import { confirm } from '@/lib/dialog';
import { dayRange, money, plural, today } from '@/lib/format';
import { type PartProps, replaceAt } from './shared';
import { addDays, type DayRange, type FormDates, type FormDeparture, type FormOption, newDeparture, REPEATS, type ScheduleType, span } from './tourForm';

const TYPES: { value: ScheduleType; label: string; text: string }[] = [
  { value: 'flexible', label: 'Any day', text: 'Travellers choose their own start' },
  { value: 'fixed', label: 'Fixed dates', text: 'The tour runs once' },
  { value: 'multiple', label: 'Several departures', text: 'You set each start' },
];

/** Start and end; moving the start keeps the length. */
function RangeFields({ value, onChange }: { value?: DayRange; onChange: (range: DayRange) => void }) {
  return (
    <>
      <DateField label="First day" value={value?.from} onChange={(from) => from && onChange({ from, to: value ? addDays(from, span(value).nights) : from })} />
      <DateField label="Last day" value={value?.to} min={value?.from} disabled={!value} onChange={(to) => to && value && onChange({ ...value, to })} hint={value ? `${plural(span(value).days, 'day')}, ${plural(span(value).nights, 'night')}` : undefined} />
    </>
  );
}

function PriceToggles({ options, value, onChange }: { options: FormOption[]; value: string[]; onChange: (ids: string[]) => void }) {
  if (!options.length) return null;
  return (
    <>
      <SectionTitle title="Prices for these dates" />
      <Card>
        {options.map((o, i) => (
          <Toggle key={o.id} label={o.name || `Price option ${i + 1}`} text={money(o.price)} value={value.includes(o.id)} onChange={(on) => onChange(on ? [...value, o.id] : value.filter((id) => id !== o.id))} />
        ))}
        <Text kind="small" color="muted">With none switched on, all of them count.</Text>
      </Card>
    </>
  );
}

export function Dates({ form, set, open, sub, close }: PartProps & { sub?: string; close: () => void }) {
  const d = form.dates;
  const patch = (next: Partial<FormDates>) => set('dates', (now) => ({ ...now, ...next }));

  const options = form.pricing.pricingOptionsEnabled ? form.pricing.pricingOptions : [];

  const index = d.departures.findIndex((x) => x.id === sub);
  if (index >= 0) {
    const departure = d.departures[index];
    const change = (next: Partial<FormDeparture>) => patch({ departures: replaceAt(d.departures, index, { ...departure, ...next }) });
    return (
      <>
        <Field label="Name" value={departure.label} onChangeText={(label) => change({ label })} placeholder="Spring departure" />
        <RangeFields value={departure.dateRange} onChange={(dateRange) => change({ dateRange })} />
        <NumberField whole label="Places" value={departure.capacity} onChange={(capacity) => change({ capacity })} hint="Leave empty to use the largest group size." />
        {/* The API reads these from each departure, not from the tour, once there are several. */}
        <PriceToggles options={options} value={departure.pricingCategory} onChange={(pricingCategory) => change({ pricingCategory })} />
        <Button
          kind="danger"
          title="Remove this departure"
          onPress={async () => {
            if (!(await confirm(`Remove ${departure.label || 'this departure'}?`, 'Travellers can no longer book it once you save.', 'Remove'))) return;
            close();
            set('dates', (now) => ({ ...now, departures: now.departures.filter((x) => x.id !== sub) }));
          }}
        />
      </>
    );
  }
  return (
    <>
      <Select label="When it runs" options={TYPES} value={d.scheduleType} onChange={(scheduleType) => patch({ scheduleType })} hint={TYPES.find((t) => t.value === d.scheduleType)?.text} />
      {d.scheduleType === 'flexible' && (
        <Card>
          <NumberField whole label="Days" value={d.days} onChange={(days) => patch({ days })} />
          <NumberField whole label="Nights" value={d.nights} onChange={(nights) => patch({ nights })} />
        </Card>
      )}
      {d.scheduleType === 'fixed' && <Card><RangeFields value={d.dateRange} onChange={(dateRange) => patch({ dateRange, ...span(dateRange) })} /></Card>}
      {d.scheduleType === 'multiple' && (
        <Card>
          {d.departures.map((x) => (
            <ListRow
              key={x.id}
              title={x.label || 'Departure'}
              text={[x.dateRange ? dayRange(x.dateRange.from, x.dateRange.to) : 'No dates yet', x.capacity ? plural(x.capacity, 'place') : ''].filter(Boolean).join(' · ')}
              onPress={() => open(x.id)}
            />
          ))}
          {!d.departures.length && <Empty icon={CalendarDays} title="No departures yet" text="Add the first date this tour starts." />}
          <Button
            kind="soft"
            title="Add a departure"
            onPress={() => {
              const departure = newDeparture(today());
              set('dates', (now) => ({ ...now, departures: [...now.departures, departure] }));
              open(departure.id);
            }}
          />
        </Card>
      )}

      {d.scheduleType !== 'multiple' && <PriceToggles options={options} value={d.pricingCategory} onChange={(pricingCategory) => patch({ pricingCategory })} />}

      <SectionTitle title="Repeats" />
      <Card>
        <Toggle
          label="This tour repeats"
          text="The same dates come back"
          value={d.isRecurring}
          onChange={(isRecurring) => patch(isRecurring ? { isRecurring, recurrencePattern: d.recurrencePattern ?? 'daily' } : { isRecurring, recurrencePattern: undefined, recurrenceInterval: undefined, recurrenceEndDate: undefined })}
        />
        {d.isRecurring && (
          <>
            <Select label="How often" options={REPEATS.map(([value, label]) => ({ value, label }))} value={d.recurrencePattern ?? 'daily'} onChange={(recurrencePattern) => patch({ recurrencePattern })} />
            <NumberField whole label="Interval" value={d.recurrenceInterval === undefined ? 1 : d.recurrenceInterval} onChange={(v) => patch({ recurrenceInterval: v })} hint="1 is every time, 2 is every second time." />
            <DateField clearable label="Stops on" value={d.recurrenceEndDate} onChange={(day) => patch({ recurrenceEndDate: day ?? undefined })} hint="Leave empty if it goes on." />
          </>
        )}
      </Card>
      {d.scheduleType !== 'flexible' && <Text kind="small" color="muted">A date can be booked once every supplier on it has confirmed.</Text>}
    </>
  );
}
