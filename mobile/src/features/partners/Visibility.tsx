import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { setTargeting } from '@/api/work/partners';
import { MultiSelect } from '@/components/form';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Button, Loading, Notice, Screen } from '@/components/ui';
import { useFresh, useSubmit } from './FormSheet';
import { businessKey, MINE } from './keys';
import { useChoices } from './PlaceSelect';
import type { TabProps } from './Workspace';

/** Which kinds of tours and places an advertiser belongs to. */
export function VisibilityTab({ business, head }: TabProps) {
  // The API only tells the current choice in answer to a change; an empty change changes nothing.
  const query = useQuery({ queryKey: businessKey(business.id, 'targeting'), queryFn: () => setTargeting(business.id, {}) });
  const fresh = useFresh(businessKey(business.id, 'targeting'));
  return (
    <Screen onRefresh={query.refetch}>
      {head}
      <QueryView query={query}>
        {(now) => fresh ? <Form business={business.id} categories={now.categories.map((c) => c.id)} destinations={now.destinations.map((d) => d.id)} /> : <Loading />}
      </QueryView>
    </Screen>
  );
}

function Form({ business, categories, destinations }: { business: string; categories: string[]; destinations: string[] }) {
  const { places, types } = useChoices();
  const [categoryIds, setCategories] = useState(categories);
  const [destinationIds, setDestinations] = useState(destinations);
  const [saved, setSaved] = useState(false);
  const { busy, error, submit } = useSubmit(businessKey(business), MINE);
  return (
    <>
      <Text color="muted">Your listing shows up with these tours and places, so the right travellers see it.</Text>
      <MultiSelect label="Tour types" options={types} value={categoryIds} onChange={(ids) => { setSaved(false); setCategories(ids); }} />
      <MultiSelect label="Places" options={places} value={destinationIds} onChange={(ids) => { setSaved(false); setDestinations(ids); }} />
      {error && <Notice tone="bad">{error}</Notice>}
      {saved && <Notice tone="good">Saved.</Notice>}
      <Button title="Save" busy={busy} onPress={() => void submit(() => setTargeting(business, { categoryIds, destinationIds })).then(setSaved)} />
    </>
  );
}
