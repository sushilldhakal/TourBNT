import { useMutation, useQuery } from '@tanstack/react-query';
import { Eye, EyeOff, ExternalLink, KeyRound } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { hasOpenAiKey, saveOpenAiKey, showOpenAiKey } from '@/api/work/settings';
import { ListRow } from '@/components/ListRow';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Button, Card, Field, Notice, Screen, SectionTitle } from '@/components/ui';
import { StatusPill, useAct, workScreen } from '@/components/work';
import { openLink } from '@/features/users/ContactLinks';

function Settings() {
  const act = useAct();
  const query = useQuery({ queryKey: ['me', 'work', 'settings'], queryFn: hasOpenAiKey });
  const [key, setKey] = useState('');
  const [typing, setTyping] = useState(false);
  // Only in memory while it is on screen, never in the saved cache.
  const [current, setCurrent] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => saveOpenAiKey(key.trim()),
    onSuccess: async () => {
      setKey('');
      setCurrent(null);
      await query.refetch();
    },
  });
  return (
    <Screen
      onRefresh={() => query.refetch()}
      footer={
        <>
          {save.isError && <Notice tone="bad">{save.error.message}</Notice>}
          {save.isSuccess && !key && <Notice tone="good">Your key is saved.</Notice>}
          <Button title="Save key" disabled={!key.trim()} busy={save.isPending} onPress={() => save.mutate()} />
        </>
      }
    >
      <SectionTitle title="Writing help (AI)" />
      <Text>With your own OpenAI key, the editor can finish your sentences, suggest improvements and write texts for tours and stories.</Text>
      <QueryView query={query}>
        {(saved) => (
          <>
            <Card>
              <Text kind="strong">OpenAI API key</Text>
              <StatusPill status={saved ? 'active' : 'none'} label={saved ? 'A key is saved' : 'No key yet'} />
              {current !== null && <Text selectable>{current || 'The saved key is empty.'}</Text>}
              {saved && (
                <Button
                  kind="soft"
                  icon={current === null ? Eye : EyeOff}
                  title={current === null ? 'Show the key' : 'Hide the key'}
                  onPress={() => (current === null ? void act(async () => setCurrent(await showOpenAiKey())) : setCurrent(null))}
                />
              )}
            </Card>
            <Field label={saved ? 'Replace it with a new key' : 'Your key'} value={key} onChangeText={(t) => { setKey(t); save.reset(); }} placeholder="sk-…" secureTextEntry={!typing} autoCapitalize="none" autoCorrect={false} autoComplete="off" hint={saved ? 'Leave empty to keep the current one.' : undefined} />
            {!!key && <Button kind="plain" icon={typing ? EyeOff : Eye} title={typing ? 'Hide what I typed' : 'Show what I typed'} onPress={() => setTyping(!typing)} />}
          </>
        )}
      </QueryView>
      <View>
        <ListRow icon={KeyRound} title="Get a key" text="On platform.openai.com" onPress={() => openLink('https://platform.openai.com/api-keys')} />
        <ListRow icon={ExternalLink} title="How OpenAI works" text="Guide on platform.openai.com" onPress={() => openLink('https://platform.openai.com/docs/overview')} />
      </View>
      <Notice>Your key is encrypted before it is stored. Don&apos;t share it, and make a new one if someone else has seen it.</Notice>
    </Screen>
  );
}

export default workScreen('/work/settings', 'Settings', Settings);
