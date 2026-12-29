import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import * as Library from '@/api/work/library';
import { DocEditor } from '@/components/DocEditor';
import { NumberField, type Option, Select, Toggle } from '@/components/form';
import { Text } from '@/components/Text';
import { Button, Card, Field, Loading, Notice, styles } from '@/components/ui';
import { useSession } from '@/store/session';
import { space } from '@/theme';
import { CATEGORIES, CONTENT_TYPES, DATE_TYPES, type Draft, LINK_KIND, newOption } from './logic';

type Change<T> = (part: Partial<T>) => void;
const choices = <T extends string>(names: Record<T, string>) => (Object.entries(names) as [T, string][]).map(([value, label]) => ({ value, label }));
const swap = <T,>(list: T[], at: number, part: Partial<T>) => list.map((x, i) => (i === at ? { ...x, ...part } : x));
// Half-typed numbers are null until the form is checked.
const typed = (n: number | null) => n as number;

function Pair({ children }: { children: [React.ReactNode, React.ReactNode] }) {
  return <View style={{ flexDirection: 'row', gap: space.m }}>{children.map((c, i) => <View key={i} style={{ flex: 1 }}>{c}</View>)}</View>;
}
const PartHead = ({ title, only, onRemove }: { title: string; only: boolean; onRemove: () => void }) => (
  <View style={styles.row}><Text kind="strong" style={{ flex: 1 }}>{title}</Text>{!only && <Button kind="plain" title="Remove" onPress={onRemove} />}</View>
);

function Pricing({ draft: { options }, change }: { draft: Draft<'pricing'>; change: Change<Draft<'pricing'>> }) {
  return (
    <>
      {options.map((o, i) => {
        const set = (part: Partial<Library.PresetOption>) => change({ options: swap(options, i, part) });
        const pax = o.paxRange ?? { min: 1, max: 50 };
        return (
          <Card key={i} style={{ gap: space.m }}>
            <PartHead title={`Option ${i + 1}`} only={options.length === 1} onRemove={() => change({ options: options.filter((_, x) => x !== i) })} />
            <Field label="Name" value={o.name} onChangeText={(name) => set({ name })} placeholder="Such as Adult" />
            <Select label="For" options={choices(CATEGORIES)} value={o.category} onChange={(category) => set({ category })} />
            <NumberField label="Price per person" prefix="$" value={o.basePrice} onChange={(p) => set({ basePrice: p ?? undefined })} hint="Leave empty to fill it in for each tour." />
            <Pair>
              <NumberField whole label="Fewest" value={pax.min} onChange={(min) => set({ paxRange: { ...pax, min: typed(min) } })} />
              <NumberField whole label="Most" value={pax.max} onChange={(max) => set({ paxRange: { ...pax, max: typed(max) } })} />
            </Pair>
            <Toggle label="Can be booked" value={o.isActive !== false} onChange={(isActive) => set({ isActive })} />
          </Card>
        );
      })}
      <Button kind="soft" icon={Plus} title="Add an option" onPress={() => change({ options: [...options, newOption()] })} />
    </>
  );
}

function Dates({ draft: { type, config }, change }: { draft: Draft<'date'>; change: Change<Draft<'date'>> }) {
  const set = (part: Partial<typeof config>) => change({ config: { ...config, ...part } });
  return (
    <>
      <Select label="Dates" options={choices(DATE_TYPES)} value={type} onChange={(next) => change({ type: next, config: { defaultDays: 1, defaultNights: 0, defaultCapacity: 10, ...config } })} />
      {type === 'flexible' ? (
        <Pair>
          <NumberField whole label="Days" value={config.defaultDays} onChange={(n) => set({ defaultDays: typed(n) })} />
          <NumberField whole label="Nights" value={config.defaultNights} onChange={(n) => set({ defaultNights: typed(n) })} />
        </Pair>
      ) : <NumberField whole label={type === 'multiple' ? 'Places on each departure' : 'Places'} value={config.defaultCapacity} onChange={(n) => set({ defaultCapacity: typed(n) })} hint="You choose the days in the tour." />}
    </>
  );
}

function Pax({ draft: d, change }: { draft: Draft<'pax'>; change: Change<Draft<'pax'>> }) {
  return (
    <>
      <Pair>
        <NumberField whole label="Smallest group" value={d.minSize} onChange={(n) => change({ minSize: typed(n) })} />
        <NumberField whole label="Largest group" value={d.maxSize} onChange={(n) => change({ maxSize: typed(n) })} />
      </Pair>
      <Toggle label="Price per person" text={d.pricePerPerson ? undefined : 'Now the price is for the whole group.'} value={d.pricePerPerson} onChange={(pricePerPerson) => change({ pricePerPerson })} />
      {!d.pricePerPerson && <NumberField whole label="People in a group" value={d.groupSize} onChange={(groupSize) => change({ groupSize })} />}
    </>
  );
}

function Discount({ draft: d, change }: { draft: Draft<'discount'>; change: Change<Draft<'discount'>> }) {
  return (
    <>
      <Select label="Kind of discount" options={[{ value: 'percentage', label: 'Percentage' }, { value: 'price', label: 'Fixed amount' }]} value={d.type} onChange={(type) => change({ type })} />
      <NumberField label="Discount" prefix={d.type === 'percentage' ? '%' : '$'} value={d.value} onChange={(value) => change({ value: typed(value) })} />
    </>
  );
}

/** The website writes these as plain text; only one that came with formatting gets the full editor. */
function Content({ draft: d, change }: { draft: Draft<'content'>; change: Change<Draft<'content'>> }) {
  const [formatted] = useState(typeof d.content !== 'string' || d.content.trim().startsWith('{'));
  return (
    <>
      <Select label="Used for" options={choices(CONTENT_TYPES)} value={d.contentType} onChange={(contentType) => change({ contentType })} />
      {formatted
        ? <DocEditor label="Text" value={d.content} onChange={(content) => change({ content })} />
        : <Field label="Text" multiline value={d.content as string} onChangeText={(content) => change({ content })} hint={d.contentType === 'include' || d.contentType === 'exclude' ? 'One thing on each line.' : undefined} />}
    </>
  );
}

function Itinerary({ draft: d, change }: { draft: Draft<'itinerary'>; change: Change<Draft<'itinerary'>> }) {
  return (
    <>
      <Pair>
        <NumberField whole label="Days" value={d.days} onChange={(days) => change({ days: typed(days) })} />
        <NumberField whole label="Nights" value={d.nights} onChange={(nights) => change({ nights: typed(nights) })} />
      </Pair>
      {d.itinerary.map((item, i) => {
        const set = (part: Partial<typeof item>) => change({ itinerary: swap(d.itinerary, i, part) });
        return (
          <Card key={i} style={{ gap: space.m }}>
            <PartHead title={item.day || `Day ${i + 1}`} only={d.itinerary.length === 1} onRemove={() => change({ itinerary: d.itinerary.filter((_, x) => x !== i) })} />
            <Field label="Day" value={item.day} onChangeText={(day) => set({ day })} placeholder={`Day ${i + 1}`} />
            <Field label="Title" value={item.title} onChangeText={(title) => set({ title })} placeholder="Such as Drive to Pokhara" />
            <Field label="Description" multiline value={item.description ?? ''} onChangeText={(description) => set({ description })} />
          </Card>
        );
      })}
      <Button kind="soft" icon={Plus} title="Add a day" onPress={() => change({ itinerary: [...d.itinerary, { day: `Day ${d.itinerary.length + 1}`, title: '', description: '' }] })} />
    </>
  );
}

const PARTS = ['pricing', 'date', 'pax', 'discount', 'itinerary', 'content'] as const;
function Template({ draft: d, change }: { draft: Draft<'tour-template'>; change: Change<Draft<'tour-template'>> }) {
  const user = useSession().user!;
  const query = useQuery({
    queryKey: ['me', 'work', 'library', 'template-parts'],
    queryFn: async () => {
      const [presets, categories, destinations] = await Promise.all([
        Promise.all(PARTS.map(async (kind) => [kind, await Library.getPresets(user.id, kind)] as const)), Library.getMyActive('categories'), Library.getMyActive('destinations'),
      ]);
      return { presets: Object.fromEntries(presets) as { [K in (typeof PARTS)[number]]: Library.Presets[K][] }, categories, destinations };
    },
  });
  if (query.isPending) return <Loading />;
  if (query.isError) return <Notice tone="bad">{query.error.message}</Notice>;
  const { presets, categories, destinations } = query.data;
  const NONE = { value: '', label: 'None' };
  const pick = (key: keyof Draft<'tour-template'>, label: string, options: Option[]) => (
    <Select key={key} label={label} placeholder="None" options={[NONE, ...options]} value={d[key] || null} valueLabel="No longer there" disabled={!options.length && !d[key]} hint={options.length ? undefined : 'You have none yet.'} onChange={(id) => change({ [key]: id || null })} />
  );
  const named = (list: { id: string; name: string }[]) => list.map((x) => ({ value: x.id, label: x.name }));
  return (
    <>
      <Field label="Description (optional)" multiline value={d.description ?? ''} onChangeText={(description) => change({ description })} />
      <Text kind="heading">Presets in it</Text>
      {(Object.keys(LINK_KIND) as Library.LinkKey[]).map((key) => {
        const { kind, contentType } = LINK_KIND[key];
        return pick(key, Library.LINKS[key], named(contentType ? presets.content.filter((c) => c.contentType === contentType) : presets[kind]));
      })}
      <Text kind="heading">Filled in for a new tour</Text>
      {pick('defaultCategoryId', 'Category', named(categories))}
      {pick('defaultDestinationId', 'Destination', named(destinations))}
    </>
  );
}

const FIELDS: { [K in Library.PresetKind]: (props: { draft: Draft<K>; change: Change<Draft<K>> }) => React.ReactNode } = {
  pricing: Pricing, date: Dates, pax: Pax, discount: Discount, content: Content, itinerary: Itinerary, 'tour-template': Template,
};

/** The part of the form that depends on the kind of preset. */
export function PresetFields({ kind, draft, change }: { kind: Library.PresetKind; draft: Draft<Library.PresetKind>; change: (part: object) => void }) {
  const Fields = FIELDS[kind] as (props: { draft: Draft<Library.PresetKind>; change: (part: object) => void }) => React.ReactNode;
  return <Fields draft={draft} change={change} />;
}
