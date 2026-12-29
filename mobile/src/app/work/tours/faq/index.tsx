import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { CircleQuestionMark } from 'lucide-react-native';
import { deleteFaqs, getFaqs } from '@/api/work/library';
import { QueryView } from '@/components/QueryView';
import { workScreen } from '@/components/work';
import { PickList } from '@/features/library/PickList';
import { useSession } from '@/store/session';

function Faqs() {
  const user = useSession().user!;
  const query = useQuery({ queryKey: ['me', 'work', 'library', 'faqs'], queryFn: () => getFaqs(user.id) });
  return (
    <QueryView query={query}>
      {(faqs) => (
        <PickList
          one="question" many="questions" icon={CircleQuestionMark} about="Answer what travellers often ask once, and add it to all your tours."
          items={faqs.map((f) => ({ id: f.id, title: f.question, text: f.answer, icon: CircleQuestionMark }))}
          onRefresh={query.refetch} onDelete={deleteFaqs} onAdd={() => router.push('/work/tours/faq/new')} onOpen={(id) => router.push(`/work/tours/faq/${id}`)}
        />
      )}
    </QueryView>
  );
}

export default workScreen('/work/tours/faq', 'Questions and answers', Faqs);
