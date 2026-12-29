import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Lightbulb, Plus, X } from 'lucide-react-native';
import { createElement, useState } from 'react';
import { Pressable, View } from 'react-native';
import { type Fact, FACT_TYPES, type FactType, getFacts, saveFact } from '@/api/work/library';
import { SearchField, Select } from '@/components/form';
import { QueryView } from '@/components/QueryView';
import { Sheet } from '@/components/Sheet';
import { Text } from '@/components/Text';
import { Button, Empty, Field, Notice, Screen, styles } from '@/components/ui';
import { workScreen } from '@/components/work';
import { FACT_ICONS, factIcon, iconName } from '@/features/library/factIcons';
import { useSession } from '@/store/session';
import { radius, space, TOUCH, useTheme } from '@/theme';

const HINTS: Record<FactType, string> = {
  'Plain Text': 'You type the value in each tour.', 'Single Select': 'You choose one of the options in each tour.', 'Multi Select': 'You choose any of the options in each tour.',
};

function IconField({ value, onChange }: { value: string; onChange: (name: string) => void }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const needle = search.trim().toLowerCase();
  const shown = FACT_ICONS.filter((i) => !needle || i.words.includes(needle) || iconName(i.name).toLowerCase().includes(needle));
  return (
    <View style={{ gap: space.s }}>
      <Text kind="label">Icon</Text>
      <View style={styles.row}>
        {!!value && createElement(factIcon(value), { size: 28, color: theme.primary })}
        <Button kind="soft" title={value ? 'Change icon' : 'Choose an icon'} onPress={() => setOpen(true)} />
        {!!value && <Button kind="plain" title="Remove" onPress={() => onChange('')} />}
      </View>
      <Sheet open={open} onClose={() => setOpen(false)} title="Icon">
        <SearchField value={search} onChange={setSearch} placeholder="Search, such as bus or weather" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          {shown.map(({ icon: One, name }) => (
            <Pressable
              key={name} accessibilityRole="button" accessibilityLabel={iconName(name)} accessibilityState={{ selected: name === value }}
              onPress={() => { onChange(name); setOpen(false); }}
              style={{ width: 52, height: 52, borderRadius: radius.s, borderWidth: 1.5, borderColor: name === value ? theme.primary : theme.line, backgroundColor: theme.surface, alignItems: 'center', justifyContent: 'center' }}
            >
              <One size={24} color={theme.ink} />
            </Pressable>
          ))}
        </View>
        {!shown.length && <Text center color="muted">Nothing found</Text>}
      </Sheet>
    </View>
  );
}

function FactForm({ fact }: { fact?: Fact }) {
  const theme = useTheme();
  const client = useQueryClient();
  const [name, setName] = useState(fact?.name ?? '');
  const [type, setType] = useState<FactType>(fact?.field_type ?? 'Plain Text');
  const [options, setOptions] = useState(fact?.value ?? []);
  const [option, setOption] = useState('');
  const [icon, setIcon] = useState(fact?.icon ?? '');
  const select = type !== 'Plain Text';
  const add = () => {
    const next = option.split(',').map((o) => o.trim()).filter((o, i, all) => o && !options.includes(o) && all.indexOf(o) === i);
    setOptions([...options, ...next]);
    setOption('');
    return [...options, ...next];
  };
  const save = useMutation({
    mutationFn: () => saveFact(fact?.id ?? null, { name: name.trim(), field_type: type, value: select ? add() : fact?.field_type === type ? fact.value : [], icon }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['me', 'work'] });
      router.back();
    },
  });
  return (
    <Screen footer={<>{save.isError && <Notice tone="bad">{save.error.message}</Notice>}<Button title={fact ? 'Save changes' : 'Add fact'} busy={save.isPending} disabled={!name.trim()} onPress={() => save.mutate()} /></>}>
      <Field label="Name" value={name} onChangeText={setName} placeholder="Such as Group size" />
      <Select label="Kind of value" options={FACT_TYPES.map((value) => ({ value, label: value, text: HINTS[value] }))} value={type} hint={HINTS[type]} onChange={(next) => {
        if (type === 'Plain Text') setOptions([]);
        setType(next);
      }} />
      {select && (
        <View style={{ gap: space.s }}>
          <View style={{ flexDirection: 'row', gap: space.s, alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}><Field label="Options" value={option} onChangeText={setOption} onSubmitEditing={add} submitBehavior="submit" placeholder="Type one and add it" /></View>
            <Button kind="soft" icon={Plus} title="Add" disabled={!option.trim()} onPress={add} />
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
            {options.map((o) => (
              <Pressable key={o} accessibilityRole="button" accessibilityLabel={`Remove ${o}`} onPress={() => setOptions(options.filter((x) => x !== o))} style={[styles.chip, { minHeight: TOUCH, borderColor: theme.line, backgroundColor: theme.surface }]}>
                <Text kind="label" style={{ flexShrink: 1 }}>{o}</Text>
                <X size={16} color={theme.muted} />
              </Pressable>
            ))}
          </View>
        </View>
      )}
      <IconField value={icon} onChange={setIcon} />
      {!!fact && <Text kind="small" color="muted">Tours that use this fact get the new name and icon too.</Text>}
    </Screen>
  );
}

function FactEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const user = useSession().user!;
  const query = useQuery({ queryKey: ['me', 'work', 'library', 'facts'], queryFn: () => getFacts(user.id), enabled: id !== 'new' });
  if (id === 'new') return <><Stack.Screen options={{ title: 'New fact' }} /><FactForm /></>;
  return (
    <QueryView query={query}>
      {(facts) => {
        const fact = facts.find((f) => f.id === id);
        return fact ? <FactForm key={id} fact={fact} /> : <Screen><Empty icon={Lightbulb} title="This fact is not there any more" /></Screen>;
      }}
    </QueryView>
  );
}

export default workScreen('/work/tours/facts', 'Edit fact', FactEditor);
