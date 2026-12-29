import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Wrench } from 'lucide-react-native';
import { useState } from 'react';
import * as Library from '@/api/work/library';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Button, Empty, Field, Notice, Screen } from '@/components/ui';
import { workScreen } from '@/components/work';
import { type Draft, NEW_PRESET, PRESET_KINDS, presetInput, presetProblem, startDraft } from '@/features/library/logic';
import { PresetFields } from '@/features/library/PresetFields';
import { useSession } from '@/store/session';

function PresetForm({ kind, preset }: { kind: Library.PresetKind; preset?: Library.Preset }) {
  const user = useSession().user!;
  const client = useQueryClient();
  const [draft, setDraft] = useState<Draft<Library.PresetKind>>(preset ? startDraft(kind, preset) : NEW_PRESET[kind]);
  const change = (part: object) => setDraft((d) => ({ ...d, ...part }));
  const problem = presetProblem(kind, draft);
  const save = useMutation({
    mutationFn: () => Library.savePreset(user.id, kind, preset?.id ?? null, presetInput(kind, draft)),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['me', 'work'] });
      router.back();
    },
  });
  return (
    <Screen
      footer={(
        <>
          {save.isError ? <Notice tone="bad">{save.error.message}</Notice> : !!problem && <Text kind="small" color="muted">{problem}</Text>}
          <Button title={preset ? 'Save changes' : 'Add preset'} busy={save.isPending} disabled={!!problem} onPress={() => save.mutate()} />
        </>
      )}
    >
      <Field label="Name" value={draft.name} onChangeText={(name) => change({ name })} placeholder="What you will recognise it by" />
      <PresetFields kind={kind} draft={draft} change={change} />
    </Screen>
  );
}

function PresetEditor() {
  const { kind, id } = useLocalSearchParams<{ kind: Library.PresetKind; id: string }>();
  const user = useSession().user!;
  const known = PRESET_KINDS.find((k) => k.value === kind);
  const query = useQuery({ queryKey: ['me', 'work', 'library', 'presets', kind], queryFn: () => Library.getPresets(user.id, kind), enabled: !!known && id !== 'new' });
  if (!known) return <Screen><Empty icon={Wrench} title="There is no such preset" /></Screen>;
  if (id === 'new') return <><Stack.Screen options={{ title: `New ${known.one}` }} /><PresetForm kind={kind} /></>;
  return (
    <QueryView query={query}>
      {(presets: Library.Preset[]) => {
        const preset = presets.find((p) => p.id === id);
        return preset ? <><Stack.Screen options={{ title: `Edit ${known.one}` }} /><PresetForm key={id} kind={kind} preset={preset} /></> : <Screen><Empty icon={Wrench} title="This preset is not there any more" /></Screen>;
      }}
    </QueryView>
  );
}

export default workScreen('/work/tours/settings', 'Preset', PresetEditor);
