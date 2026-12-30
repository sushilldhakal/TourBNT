import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { getPlaces, getTourTypes, suggestPlace } from '@/api/work/partners';
import { Select } from '@/components/form';
import { Text } from '@/components/Text';
import { Button, Field } from '@/components/ui';
import { MapField } from '@/features/library/MapView';
import { FormSheet } from './FormSheet';

const options = (list: { id: string; name: string }[] | undefined) => (list ?? []).map((x) => ({ value: x.id, label: x.name })).sort((a, b) => a.label.localeCompare(b.label));
/** Approved places and kinds of tours to choose from. */
export function useChoices() {
  const places = useQuery({ queryKey: ['destinations', 'approved'], queryFn: getPlaces });
  const types = useQuery({ queryKey: ['categories', 'approved'], queryFn: getTourTypes });
  return { places: options(places.data), types: options(types.data) };
}

/** Where a business is. A place that isn't listed can be suggested; it is chosen at once and an admin checks it. */
export function PlaceSelect({ label, value, onChange, hint, canSuggest }: { label: string; value: string | null; onChange: (id: string) => void; hint?: string; canSuggest?: boolean }) {
  const { places } = useChoices();
  const [suggested, setSuggested] = useState<{ value: string; label: string } | null>(null);
  const [open, setOpen] = useState(false);
  const all = suggested ? [suggested, ...places] : places;
  return (
    <View>
      <Select label={label} options={all} value={value} valueLabel="A place that is being checked" onChange={onChange} hint={hint} placeholder="Where are you based?" />
      {canSuggest && <Button kind="plain" title="My place isn't listed" onPress={() => setOpen(true)} />}
      {open && (
        <SuggestSheet
          onClose={() => setOpen(false)}
          onDone={(place) => {
            setSuggested({ value: place.id, label: place.name });
            onChange(place.id);
          }}
        />
      )}
    </View>
  );
}

function SuggestSheet({ onClose, onDone }: { onClose: () => void; onDone: (place: { id: string; name: string }) => void }) {
  const [form, setForm] = useState({ name: '', city: '', region: '', country: 'Nepal', description: '', reason: '' });
  const [spot, setSpot] = useState<{ latitude: number; longitude: number } | null>(null);
  const field = (name: keyof typeof form) => ({ value: form[name], onChangeText: (text: string) => setForm({ ...form, [name]: text }) });
  return (
    <FormSheet
      title="Add a place"
      onClose={onClose}
      action="Add this place"
      ready={!!spot && !!form.name.trim() && !!form.country.trim() && !!form.description.trim()}
      keys={[['me', 'work', 'destinations']]}
      onSubmit={async () => onDone(await suggestPlace({ ...form, ...spot! }))}
    >
      <Text color="muted">You can use it now. Others see it once an admin has checked it.</Text>
      <Field label="Name of the place" {...field('name')} />
      <Field label="City (optional)" {...field('city')} />
      <Field label="Region (optional)" {...field('region')} />
      <Field label="Country" {...field('country')} />
      <MapField latitude={spot?.latitude ?? null} longitude={spot?.longitude ?? null} onChange={setSpot} />
      <Field multiline label="What is there to see?" {...field('description')} />
      <Field label="Why should it be added? (optional)" {...field('reason')} />
    </FormSheet>
  );
}
