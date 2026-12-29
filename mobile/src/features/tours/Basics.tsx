import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';
import { View } from 'react-native';
import { getCategoryChoices, getDestinationChoices, getDestinationName, type Named } from '@/api/work/tours';
import { DocEditor } from '@/components/DocEditor';
import { MultiSelect, Select, Toggle } from '@/components/form';
import { Text } from '@/components/Text';
import { Button, Card, Field, styles } from '@/components/ui';
import { KEY, type PartProps, useChoices } from './shared';
import { makeCode, type TourForm } from './tourForm';

const STATUSES: { value: TourForm['tourStatus']; label: string; text: string }[] = [
  { value: 'Draft', label: 'Draft', text: 'Only you can see it' },
  { value: 'Published', label: 'Published', text: 'Travellers can find and book it' },
  { value: 'Archived', label: 'Archived', text: 'Taken off the site, kept in your list' },
];

export function Basics({ form, set, tourId, admin }: PartProps) {
  const addCategory = useCallback((c: Named) => set('category', (now) => [...now, { id: c.id, name: c.name }]), [set]);
  const addPlace = useCallback((p: Named) => set('destination', p.id), [set]);
  const categories = useChoices(['categories', admin ? 'all' : 'own'], () => getCategoryChoices(admin), addCategory);
  const places = useChoices(['destinations', admin ? 'all' : 'own'], () => getDestinationChoices(admin), addPlace);
  const listed = places.items.some((p) => p.id === form.destination);
  const other = useQuery({ queryKey: [...KEY, 'choices', 'destination', form.destination], queryFn: () => getDestinationName(form.destination), enabled: !!form.destination && places.query.isSuccess && !listed });

  // The tour's own categories stay in the list, also when someone else added them.
  const own = form.category.filter((c) => !categories.items.some((i) => i.id === c.id));
  const options = [...own, ...categories.items.filter((c) => c.isActive || form.category.some((x) => x.id === c.id))];
  return (
    <>
      <Field label="Title" value={form.title} onChangeText={(v) => set('title', v)} placeholder="Annapurna Base Camp trek" error={form.title && form.title.trim().length < 3 ? 'At least 3 letters.' : null} />
      {tourId ? (
        <View style={{ gap: 4 }}>
          <Text kind="label">Tour code</Text>
          <Text selectable>{form.code}</Text>
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          <Field label="Tour code" value={form.code} onChangeText={(v) => set('code', v)} autoCapitalize="characters" hint="Leave it empty and we make one. It can't be changed later." />
          <View style={styles.row}><Button kind="soft" title="Make a code" onPress={() => set('code', makeCode())} /></View>
        </View>
      )}
      <Select label="Status" options={STATUSES} value={form.tourStatus} onChange={(v) => set('tourStatus', v)} hint={STATUSES.find((s) => s.value === form.tourStatus)?.text} />
      <Card>
        <MultiSelect
          label="Categories"
          options={options.map((c) => ({ value: c.id, label: c.name }))}
          value={form.category.map((c) => c.id)}
          onChange={(ids) => set('category', ids.map((id) => form.category.find((c) => c.id === id) ?? { id, name: options.find((o) => o.id === id)?.name ?? id }))}
          placeholder={categories.query.isPending ? 'Loading' : 'Choose categories'}
          hint={categories.query.isSuccess && !options.length ? 'You have no categories yet. Add one to choose it here.' : undefined}
        />
        <Button kind="soft" title="Add a category" onPress={() => categories.add('/work/tours/categories')} />
      </Card>
      <Card>
        <Select
          label="Destination"
          options={places.items.filter((p) => p.isActive || p.id === form.destination).map((p) => ({ value: p.id, label: p.name, text: p.country ?? undefined }))}
          value={form.destination}
          valueLabel={other.data?.name ?? 'Loading'}
          onChange={(v) => set('destination', v)}
          placeholder={places.query.isPending ? 'Loading' : 'Choose a destination'}
          hint={places.query.isSuccess && !places.items.length && !form.destination ? 'You have no destinations yet. Add one to choose it here.' : undefined}
        />
        <Button kind="soft" title="Add a destination" onPress={() => places.add('/work/tours/destination')} />
      </Card>
      <Card><Toggle label="Questions from travellers" text="People can ask about this tour before they book" value={form.enquiry} onChange={(v) => set('enquiry', v)} /></Card>
    </>
  );
}

export function Texts({ form, set }: PartProps) {
  return (
    <>
      <Field label="Short summary" multiline value={form.excerpt} onChangeText={(v) => set('excerpt', v)} hint="One or two sentences for lists and search results." />
      <DocEditor label="Description" value={form.description} onChange={(v) => set('description', v)} placeholder="What is this trip like?" />
    </>
  );
}

export function Included({ form, set }: PartProps) {
  return (
    <>
      <DocEditor label="Included in the price" value={form.include} onChange={(v) => set('include', v)} placeholder="Airport transfers, permits, breakfast" />
      <DocEditor label="Not included" value={form.exclude} onChange={(v) => set('exclude', v)} placeholder="Flights, insurance, tips" />
    </>
  );
}
