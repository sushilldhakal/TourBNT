import { useQuery } from '@tanstack/react-query';
import { CircleCheck } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { SectionList, View } from 'react-native';
import { getDirectory } from '@/api/work/messages';
import { SearchField, useSettled } from '@/components/form';
import { Sheet } from '@/components/Sheet';
import { Text } from '@/components/Text';
import { Button, Loading, Notice } from '@/components/ui';
import { PersonRow } from '@/features/users/PersonRow';
import { space, useTheme } from '@/theme';

export interface Pick {
  id: string;
  name: string;
}

/** Finds people by name or email. Without `many` a tap chooses and closes. */
export function PeoplePicker({ open, title, many, value = [], action = 'Done', busy, children, onClose, onPick }: {
  open: boolean; title: string; many?: boolean; value?: Pick[]; action?: string; busy?: boolean; children?: ReactNode; onClose: () => void; onPick: (people: Pick[]) => void;
}) {
  const theme = useTheme();
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<Pick[]>(value);
  const [was, setWas] = useState(open);
  if (was !== open) {
    setWas(open);
    if (open) setChosen(value);
  }
  const q = useSettled(text.trim());
  const query = useQuery({ queryKey: ['me', 'work', 'messages', 'directory', q], queryFn: ({ signal }) => getDirectory(q, signal), enabled: open, placeholderData: (old) => old });
  const sections = (query.data ?? []).filter((g) => g.items.length).map((g) => ({ ...g, data: g.items }));
  return (
    <Sheet still open={open} onClose={onClose} title={title} footer={many ? <Button title={chosen.length ? `${action} (${chosen.length})` : action} disabled={!chosen.length} busy={busy} onPress={() => onPick(chosen)} /> : undefined}>
      {children}
      <SearchField value={text} onChange={setText} placeholder="Name or email" />
      {query.isError && <Notice tone="bad">{query.error.message}</Notice>}
      {query.isPending ? <Loading /> : (
        <SectionList
          style={{ flexGrow: 0 }}
          sections={sections}
          keyExtractor={(u) => u.id}
          stickySectionHeadersEnabled={false}
          keyboardShouldPersistTaps="handled"
          renderSectionHeader={({ section }) => (
            <Text kind="label" color="muted" style={{ paddingTop: space.l }}>{section.label} · {section.total > section.data.length ? `${section.data.length} of ${section.total}, search for more` : section.total}</Text>
          )}
          renderItem={({ item }) => {
            const on = chosen.some((c) => c.id === item.id);
            return (
              <PersonRow
                name={item.name}
                image={item.avatar}
                text={item.email}
                end={on ? <CircleCheck accessibilityLabel="Chosen" size={24} color={theme.primary} /> : undefined}
                onPress={() => (many ? setChosen(on ? chosen.filter((c) => c.id !== item.id) : [...chosen, item]) : onPick([item]))}
              />
            );
          }}
          ListEmptyComponent={<View style={{ paddingVertical: space.xl }}><Text center color="muted">Nobody found</Text></View>}
        />
      )}
    </Sheet>
  );
}
