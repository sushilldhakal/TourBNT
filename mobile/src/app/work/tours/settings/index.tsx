import { useQuery } from '@tanstack/react-query';
import { type Href, router } from 'expo-router';
import { Copy, Pencil, Trash2, Wrench } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import * as Library from '@/api/work/library';
import { Filters } from '@/components/form';
import { ListRow } from '@/components/ListRow';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Empty, Screen } from '@/components/ui';
import { HeaderAdd, More, useAct, workScreen } from '@/components/work';
import { PRESET_KINDS, presetSummary } from '@/features/library/logic';
import { plural } from '@/lib/format';
import { toPlainText } from '@/lib/richText';
import { useSession } from '@/store/session';

function Presets() {
  const user = useSession().user!;
  const [kind, setKind] = useState<Library.PresetKind>('pricing');
  const { label, one, text } = PRESET_KINDS.find((k) => k.value === kind)!;
  const query = useQuery({ queryKey: ['me', 'work', 'library', 'presets', kind], queryFn: () => Library.getPresets(user.id, kind) });
  const act = useAct(['me', 'work']);
  const open = (id: string) => router.push(`/work/tours/settings/${kind}/${id}` as Href);
  return (
    <Screen onRefresh={query.refetch}>
      <HeaderAdd label={`New ${one}`} onPress={() => open('new')} />
      <Text color="muted">Presets are parts of a tour you use again and again. Make one here, then apply it when you add or edit a tour.</Text>
      <Filters options={PRESET_KINDS} value={kind} onChange={setKind} />
      <Text kind="small" color="muted">{text}</Text>
      <QueryView query={query}>
        {(presets: Library.Preset[]) => presets.length ? (
          <View>
            {presets.map((p) => (
              <ListRow
                key={p.id} title={p.name} onPress={() => open(p.id)}
                text={[presetSummary(kind, p, Library.LINKS), 'content' in p && toPlainText(p.content).replace(/\s+/g, ' ').slice(0, 80), `Used ${plural(p.usageCount ?? 0, 'time')}`].filter(Boolean).join(' · ')}
                action={(
                  <More title={p.name} actions={[
                    { title: 'Edit', icon: Pencil, onPress: () => open(p.id) },
                    { title: 'Make a copy', icon: Copy, onPress: () => void act(() => Library.copyPreset(user.id, kind, p.id)) },
                    { title: 'Delete', icon: Trash2, danger: true, onPress: () => void act(() => Library.deletePreset(user.id, kind, p.id), { title: `Delete ${p.name}?`, text: 'This can\'t be undone. Tours that were filled in with it stay as they are.', action: 'Delete' }) },
                  ]} />
                )}
              />
            ))}
          </View>
        ) : <Empty icon={Wrench} title={`No ${label.toLowerCase()} yet`} action={`New ${one}`} onAction={() => open('new')} />}
      </QueryView>
    </Screen>
  );
}

export default workScreen('/work/tours/settings', 'Presets', Presets);
