import { useLocalSearchParams } from 'expo-router';
import { workScreen } from '@/components/work';
import { EditTour } from '@/features/tours/Editor';

function Edit() {
  const { id, day } = useLocalSearchParams<{ id: string; day?: string }>();
  return <EditTour id={id} dayIndex={day && /^\d+$/.test(day) ? Number(day) : undefined} />;
}

export default workScreen('/work/tours/edit', 'Edit tour', Edit);
