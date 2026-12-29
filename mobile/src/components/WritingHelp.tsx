import { useMutation } from '@tanstack/react-query';
import { View } from 'react-native';
import { useState } from 'react';
import { api } from '@/api/client';
import { Sheet } from './Sheet';
import { Text } from './Text';
import { Button, Card, Chip, Field, Notice } from './ui';

const WISHES = [['improve', 'Improve'], ['fix', 'Fix spelling'], ['shorter', 'Shorter'], ['longer', 'Longer'], ['continue', 'Continue']] as const;
interface Answer {
  completion: string;
  remainingToday?: number;
}

/** The website editor's AI help for one paragraph. */
export function WritingHelp({ text, onReplace, onAdd, onClose }: { text: string; onReplace: (text: string) => void; onAdd: (text: string) => void; onClose: () => void }) {
  const [command, setCommand] = useState('');
  // Another wish works on the last answer.
  const [answer, setAnswer] = useState('');
  const ask = useMutation({
    mutationFn: async (option: (typeof WISHES)[number][0] | 'zap') =>
      (await api.post<{ data: Answer }>('/ai/generate', { prompt: answer || text.trim() || command.trim(), option, ...(option === 'zap' ? { command: command.trim() } : {}) })).data,
    onSuccess: (data) => setAnswer(data.completion.trim()),
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title="Writing help"
      footer={answer ? (
        <>
          <Button title="Use instead of my text" onPress={() => onReplace(answer)} />
          <Button kind="soft" title="Add below my text" onPress={() => onAdd(answer)} />
        </>
      ) : undefined}
    >
      {!!text.trim() && (
        <>
          <Text kind="small" color="muted" numberOfLines={3}>{text}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {WISHES.map(([option, label]) => <Chip key={option} label={label} on={ask.isPending && ask.variables === option} onPress={() => !ask.isPending && ask.mutate(option)} />)}
          </View>
        </>
      )}
      <Field label="Or say what you want" value={command} onChangeText={setCommand} multiline placeholder="Write two sentences about the view from Poon Hill" />
      <Button kind="soft" title="Write it" busy={ask.isPending && ask.variables === 'zap'} disabled={!command.trim() || ask.isPending} onPress={() => ask.mutate('zap')} />
      {ask.isError && <Notice tone="bad">{ask.error.message}</Notice>}
      {!!answer && <Card><Text selectable>{answer}</Text></Card>}
      {ask.data?.remainingToday !== undefined && <Text kind="small" color="muted">{ask.data.remainingToday} left today</Text>}
    </Sheet>
  );
}
