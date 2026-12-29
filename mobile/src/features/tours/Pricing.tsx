import { useState } from 'react';
import { View } from 'react-native';
import { DateField, NumberField, Select, Toggle } from '@/components/form';
import { ListRow } from '@/components/ListRow';
import { Text } from '@/components/Text';
import { Button, Card, Empty, Field, Notice, SectionTitle } from '@/components/ui';
import { confirm } from '@/lib/dialog';
import { money } from '@/lib/format';
import { Tag } from 'lucide-react-native';
import { PresetSelect } from './Presets';
import { type PartProps, replaceAt } from './shared';
import { type FormDiscount, type FormOption, type FormPricing, newOption, noPayment, presetDiscount, presetOption, PRICE_GROUPS } from './tourForm';

const offText = (type: string | undefined, value: number | null | undefined) => (type === 'price' ? `${money(value)} off` : `${value ?? 0}% off`);

export function DiscountCard({ value, onChange, userId, text }: { value: FormDiscount; onChange: (next: FormDiscount) => void; userId: string; text: string }) {
  const percent = value.type === 'percentage';
  const { dateRange: range } = value;
  return (
    <Card>
      <Toggle label="Discount" text={text} value={value.discountEnabled} onChange={(discountEnabled) => onChange({ ...value, discountEnabled })} />
      {value.discountEnabled && (
        <>
          <PresetSelect userId={userId} kind="discount" label="Discount preset" describe={(p) => offText(p.type, p.value)} onUse={(p) => onChange(presetDiscount(value, p))} />
          <Select label="Kind of discount" options={[{ value: 'percentage', label: 'Percent' }, { value: 'price', label: 'Fixed amount' }]} value={value.type} onChange={(type) => onChange({ ...value, type })} />
          <NumberField
            label={percent ? 'Percent off' : 'Amount off'} prefix={percent ? '%' : 'US$'} value={value.value} onChange={(v) => onChange({ ...value, value: v })}
            error={percent && (value.value ?? 0) > 100 ? "It can't be more than 100%." : null}
          />
          <DateField clearable label="From" value={range?.from} onChange={(from) => onChange({ ...value, dateRange: from ? { from, to: range && range.to >= from ? range.to : from } : undefined })} hint="Leave empty and it is always on." />
          {!!range && <DateField label="Until" value={range.to} min={range.from} onChange={(to) => to && onChange({ ...value, dateRange: { ...range, to } })} />}
        </>
      )}
    </Card>
  );
}

function OptionForm({ option, onChange, onRemove, userId }: { option: FormOption; onChange: (next: FormOption) => void; onRemove: () => void; userId: string }) {
  const { paxRange: pax } = option;
  return (
    <>
      <Field label="Name" value={option.name} onChangeText={(name) => onChange({ ...option, name })} placeholder="Adult" />
      <Select label="Who it is for" options={PRICE_GROUPS.map(([value, label]) => ({ value, label }))} value={option.category} onChange={(category) => onChange({ ...option, category })} />
      {option.category === 'custom' && <Field label="Your own name for them" value={option.customCategory} onChangeText={(customCategory) => onChange({ ...option, customCategory })} placeholder="Resident" error={option.customCategory.trim() ? null : 'Needed, travellers see this.'} />}
      <NumberField label="Price" prefix="US$" value={option.price} onChange={(price) => onChange({ ...option, price })} />
      <NumberField whole label="Fewest people" value={pax.min} onChange={(min) => onChange({ ...option, paxRange: { ...pax, min } })} />
      <NumberField whole label="Most people" value={pax.max} onChange={(max) => onChange({ ...option, paxRange: { ...pax, max } })} error={pax.min && pax.max && pax.max < pax.min ? 'Smaller than the fewest.' : null} />
      <DiscountCard value={option.discount} onChange={(discount) => onChange({ ...option, discount })} userId={userId} text="Only for this price" />
      <Button kind="danger" title="Remove this price option" onPress={onRemove} />
    </>
  );
}

export function Pricing({ form, set, open, userId, sub, close }: PartProps & { sub?: string; close: () => void }) {
  const p = form.pricing;
  const patch = (next: Partial<FormPricing>) => set('pricing', (now) => ({ ...now, ...next }));
  const [used, setUsed] = useState<string[]>([]);
  const pay = (next: Partial<FormPricing['paymentOptions']>) => patch({ paymentOptions: { ...p.paymentOptions, ...next } });

  const index = p.pricingOptions.findIndex((o) => o.id === sub);
  if (index >= 0) {
    return (
      <OptionForm
        option={p.pricingOptions[index]}
        userId={userId}
        onChange={(option) => patch({ pricingOptions: replaceAt(p.pricingOptions, index, option) })}
        onRemove={async () => {
          if (!(await confirm(`Remove ${p.pricingOptions[index].name || 'this price option'}?`, 'Departures that use it lose it too.', 'Remove'))) return;
          close();
          set('pricing', (now) => ({ ...now, pricingOptions: now.pricingOptions.filter((o) => o.id !== sub) }));
          const without = (ids: string[]) => ids.filter((id) => id !== sub);
          set('dates', (now) => (JSON.stringify(now).includes(sub!) ? { ...now, pricingCategory: without(now.pricingCategory), departures: now.departures.map((d) => ({ ...d, pricingCategory: without(d.pricingCategory) })) } : now));
        }}
      />
    );
  }
  return (
    <>
      <Card>
        <Toggle label="Price per person" text={p.pricePerPerson ? 'Each traveller pays the price' : 'The price is for the whole group'} value={p.pricePerPerson} onChange={(pricePerPerson) => patch({ pricePerPerson })} />
        <NumberField label={p.pricePerPerson ? 'Price per person' : 'Price per group'} prefix="US$" value={p.price} onChange={(price) => patch({ price })} />
        <DateField clearable label="Sell until" value={p.priceLockDate} onChange={(priceLockDate) => patch({ priceLockDate })} hint="The tour is hidden after this day. Leave empty to keep selling." />
      </Card>

      <SectionTitle title="Group size" />
      <Card>
        <PresetSelect
          userId={userId} kind="pax" label="Group size preset" describe={(x) => `${x.minSize} to ${x.maxSize} people, price per ${x.pricePerPerson ? 'person' : 'group'}`}
          onUse={(x) => patch({ minSize: x.minSize ?? 1, maxSize: x.maxSize ?? 10, pricePerPerson: x.pricePerPerson ?? true })}
        />
        <NumberField whole label="Smallest group" value={p.minSize} onChange={(minSize) => patch({ minSize })} />
        <NumberField whole label="Largest group" value={p.maxSize} onChange={(maxSize) => patch({ maxSize })} error={p.minSize && p.maxSize && p.maxSize < p.minSize ? 'Smaller than the smallest group.' : null} />
      </Card>

      <SectionTitle title="Discount" />
      <DiscountCard value={p.discount} onChange={(discount) => patch({ discount })} userId={userId} text="Taken off the price above" />

      <SectionTitle title="Different prices" />
      <Card>
        <Toggle label="Several price options" text="For example adults, children and seniors" value={p.pricingOptionsEnabled} onChange={(pricingOptionsEnabled) => patch({ pricingOptionsEnabled })} />
        {p.pricingOptionsEnabled && (
          <>
            {p.pricingOptions.map((o, i) => (
              <ListRow
                key={o.id}
                title={o.name || `Price option ${i + 1}`}
                text={[money(o.price), o.category === 'custom' ? o.customCategory : PRICE_GROUPS.find((g) => g[0] === o.category)?.[1], `${o.paxRange.min ?? 1} to ${o.paxRange.max ?? 22} people`, o.discount.discountEnabled ? offText(o.discount.type, o.discount.value) : ''].filter(Boolean).join(' · ')}
                onPress={() => open(o.id)}
              />
            ))}
            {!p.pricingOptions.length && <Empty icon={Tag} title="No price options yet" text="Add one, or fill them in from a preset." />}
            <Button
              kind="soft"
              title="Add a price option"
              onPress={() => {
                const option = newOption();
                set('pricing', (now) => ({ ...now, pricingOptions: [...now.pricingOptions, option] }));
                open(option.id);
              }}
            />
            <PresetSelect
              userId={userId} kind="pricing" label="Add options from a preset" skip={used} describe={(x) => (x.options ?? []).map((o) => o.name).join(', ')}
              onUse={(x) => {
                setUsed((now) => [...now, x.id]);
                set('pricing', (now) => ({ ...now, pricingOptions: [...now.pricingOptions, ...(x.options ?? []).map(presetOption)] }));
              }}
            />
          </>
        )}
      </Card>

      <SectionTitle title="Ways to pay" />
      <Card>
        <Toggle label="Full payment" text="Everything at booking" value={p.paymentOptions.fullPaymentEnabled} onChange={(fullPaymentEnabled) => pay({ fullPaymentEnabled })} />
        <Toggle label="Deposit" text="A part now, the rest later" value={p.paymentOptions.depositEnabled} onChange={(depositEnabled) => pay({ depositEnabled })} />
        {p.paymentOptions.depositEnabled && (
          <NumberField whole label="Deposit" prefix="%" value={p.paymentOptions.depositPercentage} onChange={(v) => pay({ depositPercentage: v === null ? null : Math.min(99, Math.max(1, v)) })} hint="From 1 to 99." />
        )}
        <Toggle label="Pay on arrival" text="Nothing now, everything in person" value={p.paymentOptions.payOnArrivalEnabled} onChange={(payOnArrivalEnabled) => pay({ payOnArrivalEnabled })} />
        {noPayment(p) && <Notice tone="bad">Switch at least one on, or nobody can book this tour.</Notice>}
      </Card>
      <View>
        <Text kind="small" color="muted">Prices are in US dollars.</Text>
      </View>
    </>
  );
}
