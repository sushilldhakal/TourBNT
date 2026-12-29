import { Check, ListChecks, type LucideIcon, Pencil, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { SearchField } from '@/components/form';
import { ListRow } from '@/components/ListRow';
import { Button, Empty, Screen, styles } from '@/components/ui';
import { HeaderAdd, More, useAct } from '@/components/work';
import { plural } from '@/lib/format';
import { useTheme } from '@/theme';

interface Item {
  id: string;
  title: string;
  text: string;
  icon: LucideIcon;
}

export function Tick({ on }: { on: boolean }) {
  const theme = useTheme();
  return (
    <View accessibilityLabel={on ? 'Chosen' : 'Not chosen'} style={{ width: 28, height: 28, borderRadius: 8, borderWidth: 2, borderColor: on ? theme.primary : theme.line, backgroundColor: on ? theme.primary : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
      {on && <Check size={18} color={theme.onPrimary} />}
    </View>
  );
}

/** A list to search, open, and delete from, one by one or several at once. For facts and questions. */
export function PickList({ items, one, many, icon, about, onRefresh, onAdd, onOpen, onDelete }: {
  items: Item[]; one: string; many: string; icon: LucideIcon; about: string;
  onRefresh: () => Promise<unknown>; onAdd: () => void; onOpen: (id: string) => void; onDelete: (ids: string[]) => Promise<unknown>;
}) {
  const act = useAct(['me', 'work']);
  const [search, setSearch] = useState('');
  /** Null while not selecting. */
  const [chosen, setChosen] = useState<string[] | null>(null);
  const needle = search.trim().toLowerCase();
  const list = needle ? items.filter((i) => `${i.title} ${i.text}`.toLowerCase().includes(needle)) : items;
  const remove = async (ids: string[]) => {
    const what = ids.length === 1 ? `this ${one}` : plural(ids.length, one, many);
    if (await act(() => onDelete(ids), { title: `Delete ${what}?`, text: 'Tours that already use it keep their own copy.', action: 'Delete' })) setChosen(null);
  };
  const add = <HeaderAdd label={`New ${one}`} onPress={onAdd} />;
  if (!items.length) return <Screen onRefresh={onRefresh}>{add}<Empty icon={icon} title={`No ${many} yet`} text={about} action={`New ${one}`} onAction={onAdd} /></Screen>;
  return (
    <Screen
      onRefresh={onRefresh}
      footer={chosen && (
        <View style={styles.row}>
          <Button grow kind="danger" icon={Trash2} title={`Delete ${chosen.length}`} disabled={!chosen.length} onPress={() => void remove(chosen)} />
          <Button kind="plain" title="Cancel" onPress={() => setChosen(null)} />
        </View>
      )}
    >
      {add}
      <SearchField value={search} onChange={setSearch} placeholder={`Search ${many}`} />
      <View style={styles.row}>
        {chosen
          ? <Button kind="soft" icon={ListChecks} title={list.every((i) => chosen.includes(i.id)) ? 'Select none' : `Select all ${list.length}`} onPress={() => setChosen(list.every((i) => chosen.includes(i.id)) ? [] : list.map((i) => i.id))} />
          : <Button kind="soft" icon={ListChecks} title="Select several" onPress={() => setChosen([])} />}
      </View>
      {list.length ? (
        <View>
          {list.map((i) => {
            const on = !!chosen?.includes(i.id);
            return (
              <ListRow
                key={i.id} title={i.title} text={i.text} icon={i.icon}
                onPress={() => (chosen ? setChosen(on ? chosen.filter((x) => x !== i.id) : [...chosen, i.id]) : onOpen(i.id))}
                end={chosen && <Tick on={on} />}
                action={chosen ? undefined : <More title={i.title} actions={[{ title: 'Edit', icon: Pencil, onPress: () => onOpen(i.id) }, { title: 'Delete', icon: Trash2, danger: true, onPress: () => void remove([i.id]) }]} />}
              />
            );
          })}
        </View>
      ) : <Empty icon={icon} title="Nothing found" text="Try another word." />}
    </Screen>
  );
}
