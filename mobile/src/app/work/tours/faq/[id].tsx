import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { CircleQuestionMark } from 'lucide-react-native';
import { useState } from 'react';
import { type Faq, getFaqs, saveFaq } from '@/api/work/library';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Button, Empty, Field, Notice, Screen } from '@/components/ui';
import { workScreen } from '@/components/work';
import { useSession } from '@/store/session';

function FaqForm({ faq }: { faq?: Faq }) {
  const client = useQueryClient();
  const [question, setQuestion] = useState(faq?.question ?? '');
  const [answer, setAnswer] = useState(faq?.answer ?? '');
  const save = useMutation({
    mutationFn: () => saveFaq(faq?.id ?? null, { question: question.trim(), answer: answer.trim() }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['me', 'work'] });
      router.back();
    },
  });
  return (
    <Screen footer={<>{save.isError && <Notice tone="bad">{save.error.message}</Notice>}<Button title={faq ? 'Save changes' : 'Add question'} busy={save.isPending} disabled={!question.trim() || !answer.trim()} onPress={() => save.mutate()} /></>}>
      <Field label="Question" value={question} onChangeText={setQuestion} placeholder="Such as Do I need a permit?" />
      <Field label="Answer" multiline value={answer} onChangeText={setAnswer} />
      {!!faq && <Text kind="small" color="muted">Tours that use this question change too.</Text>}
    </Screen>
  );
}

function FaqEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const user = useSession().user!;
  const query = useQuery({ queryKey: ['me', 'work', 'library', 'faqs'], queryFn: () => getFaqs(user.id), enabled: id !== 'new' });
  if (id === 'new') return <><Stack.Screen options={{ title: 'New question' }} /><FaqForm /></>;
  return (
    <QueryView query={query}>
      {(faqs) => {
        const faq = faqs.find((f) => f.id === id);
        return faq ? <FaqForm key={id} faq={faq} /> : <Screen><Empty icon={CircleQuestionMark} title="This question is not there any more" /></Screen>;
      }}
    </QueryView>
  );
}

export default workScreen('/work/tours/faq', 'Edit question', FaqEditor);
