import { useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import * as Api from '@/api';
import { FilteredTours } from '@/components/FilteredTours';

export default function CategoryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const category = useQuery({ queryKey: ['categories'], queryFn: () => Api.getCategories() }).data?.find((c) => c.id === id);
  return (
    <>
      <Stack.Screen options={{ title: category?.name ?? '' }} />
      <FilteredTours filters={{ category: id }} title={category?.name} text={category?.description} image={category?.imageUrl} />
    </>
  );
}
