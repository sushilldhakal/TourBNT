import type { TourFact } from '@tourbnt/shared';
import { useCallback } from 'react';
import { View } from 'react-native';
import { type FactChoice, type FaqChoice, getFactChoices, getFaqChoices } from '@/api/work/tours';
import { MultiSelect, Select } from '@/components/form';
import { Text } from '@/components/Text';
import { Button, Card, Field, Notice, styles } from '@/components/ui';
import { OrderTools, type PartProps, replaceAt, useChoices } from './shared';
import type { FormFact } from './tourForm';

/** Values are kept as a word, a list of words, or { label, value } pairs. */
const wordsOf = (value: TourFact['value'] | unknown): string[] =>
  [value ?? []].flat().map((v) => (typeof v === 'object' && v ? (v as { value?: string; label?: string }).value ?? (v as { label?: string }).label ?? '' : String(v))).filter(Boolean);
const TYPES: FormFact['field_type'][] = ['Plain Text', 'Single Select', 'Multi Select'];
const asFact = (f: FactChoice): FormFact => ({ factId: f.id, title: f.name, icon: f.icon || 'info', field_type: TYPES.find((t) => t === f.field_type) ?? 'Plain Text', value: [] });

function FactValue({ fact, choices, onChange }: { fact: FormFact; choices: FactChoice[]; onChange: (value: FormFact['value']) => void }) {
  const chosen = wordsOf(fact.value);
  if (fact.field_type === 'Plain Text') return <Field label={fact.title || 'Text'} value={chosen[0] ?? ''} onChangeText={onChange} />;
  const master = choices.find((f) => f.id === fact.factId) ?? choices.find((f) => f.name.trim() === fact.title.trim());
  // A value whose option was taken away can still be seen and switched off.
  const options = [...new Set([...wordsOf(master?.value), ...chosen])].map((v) => ({ value: v, label: v }));
  return fact.field_type === 'Single Select'
    ? <Select label={fact.title} options={options} value={chosen[0]} onChange={(v) => onChange([v])} />
    : <MultiSelect label={fact.title} options={options} value={chosen} onChange={onChange} />;
}

export function Facts({ form, set, userId }: PartProps) {
  const add = useCallback((f: FactChoice) => set('facts', (now) => [...now, asFact(f)]), [set]);
  const choices = useChoices(['facts'], () => getFactChoices(userId), add);
  const left = choices.items.filter((c) => !form.facts.some((f) => f.factId === c.id || f.title.trim() === c.name.trim()));
  return (
    <>
      <Text color="muted">Short details such as length, difficulty or group size, shown with an icon.</Text>
      {form.facts.map((fact, i) => (
        <Card key={`${fact.factId ?? fact.title}-${i}`} style={{ paddingTop: 4 }}>
          <View style={styles.row}>
            <Text kind="strong" style={{ flex: 1 }} numberOfLines={2}>{fact.title || 'Untitled'}</Text>
            <OrderTools list={form.facts} index={i} name={fact.title || `fact ${i + 1}`} onChange={(list) => set('facts', list)} />
          </View>
          <FactValue fact={fact} choices={choices.items} onChange={(value) => set('facts', (now) => replaceAt(now, i, { ...now[i], value }))} />
        </Card>
      ))}
      {!!choices.query.error && <Notice tone="bad">{choices.query.error.message}</Notice>}
      <Select
        label="Add a fact"
        options={left.map((c) => ({ value: c.id, label: c.name, text: wordsOf(c.value).join(', ') || undefined }))}
        value={null}
        onChange={(id) => add(left.find((c) => c.id === id)!)}
        placeholder={choices.query.isPending ? 'Loading' : left.length ? 'Choose from your facts' : 'All your facts are on this tour'}
        disabled={!left.length}
      />
      <Button kind="soft" title="Make a new fact" onPress={() => choices.add('/work/tours/facts')} />
    </>
  );
}

export function Faqs({ form, set, userId }: PartProps) {
  const add = useCallback((f: FaqChoice) => set('faqs', (now) => [...now, { faqId: f.id, question: f.question, answer: f.answer }]), [set]);
  const choices = useChoices(['faqs'], () => getFaqChoices(userId), add);
  const left = choices.items.filter((c) => !form.faqs.some((f) => f.faqId === c.id || f.question.trim() === c.question.trim()));
  return (
    <>
      <Text color="muted">Questions people often ask. You can fit an answer to this tour.</Text>
      {form.faqs.map((faq, i) => (
        <Card key={`${faq.faqId ?? 'own'}-${i}`} style={{ paddingTop: 4 }}>
          <View style={styles.row}>
            <Text kind="strong" style={{ flex: 1 }}>{faq.question || `Question ${i + 1}`}</Text>
            <OrderTools list={form.faqs} index={i} name={`question ${i + 1}`} onChange={(list) => set('faqs', list)} />
          </View>
          <Field label="Answer" multiline value={faq.answer} onChangeText={(answer) => set('faqs', (now) => replaceAt(now, i, { ...now[i], answer }))} />
        </Card>
      ))}
      {!!choices.query.error && <Notice tone="bad">{choices.query.error.message}</Notice>}
      <Select
        label="Add a question"
        options={left.map((c) => ({ value: c.id, label: c.question }))}
        value={null}
        onChange={(id) => add(left.find((c) => c.id === id)!)}
        placeholder={choices.query.isPending ? 'Loading' : left.length ? 'Choose from your questions' : 'All your questions are on this tour'}
        disabled={!left.length}
      />
      <Button kind="soft" title="Make a new question" onPress={() => choices.add('/work/tours/faq')} />
    </>
  );
}
