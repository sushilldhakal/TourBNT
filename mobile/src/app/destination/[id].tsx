import { useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import * as Api from '@/api';
import { FilteredTours } from '@/components/FilteredTours';

export default function DestinationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const place = useQuery({ queryKey: ['destinations'], queryFn: () => Api.getDestinations() }).data?.find((d) => d.id === id);
  return (
    <>
      <Stack.Screen options={{ title: place?.name ?? '' }} />
      <FilteredTours filters={{ destination: id }} title={place?.name} text={place?.description} image={place?.coverImage} />
    </>
  );
}
