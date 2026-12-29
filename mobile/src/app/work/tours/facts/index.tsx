import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Lightbulb } from 'lucide-react-native';
import { deleteFacts, getFacts } from '@/api/work/library';
import { QueryView } from '@/components/QueryView';
import { workScreen } from '@/components/work';
import { factIcon } from '@/features/library/factIcons';
import { PickList } from '@/features/library/PickList';
import { useSession } from '@/store/session';

function Facts() {
  const user = useSession().user!;
  const query = useQuery({ queryKey: ['me', 'work', 'library', 'facts'], queryFn: () => getFacts(user.id) });
  return (
    <QueryView query={query}>
      {(facts) => (
        <PickList
          one="fact" many="facts" icon={Lightbulb} about="Short things to know about a tour, such as its length, the group size or the best season. Write them once and use them in all your tours."
          items={facts.map((f) => ({ id: f.id, title: f.name, text: [f.field_type, f.value.join(', ')].filter(Boolean).join(' · '), icon: factIcon(f.icon) }))}
          onRefresh={query.refetch} onDelete={deleteFacts} onAdd={() => router.push('/work/tours/facts/new')} onOpen={(id) => router.push(`/work/tours/facts/${id}`)}
        />
      )}
    </QueryView>
  );
}

export default workScreen('/work/tours/facts', 'Facts', Facts);
