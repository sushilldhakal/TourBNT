import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ScrollView } from 'react-native';
import { findSuppliers, type RequestRole } from '@/api/work/operations';
import { Filters, SearchField, useSettled } from '@/components/form';
import { ListRow } from '@/components/ListRow';
import { QueryView } from '@/components/QueryView';
import { Sheet } from '@/components/Sheet';
import { Text } from '@/components/Text';
import { words } from '@/lib/format';
import { space } from '@/theme';

const NOUN: Record<RequestRole, string> = { transport: 'travel companies', accommodation: 'hotels and guesthouses', meals: 'restaurants', guide: 'guides', other: 'suppliers' };

/** Businesses that can take over from a supplier: in the tour's area first, best rated on top. */
export function ReplaceSheet({ role, current, destinationId, onPick, onClose }: {
  role: RequestRole; current: string | null; destinationId?: string | null; onPick: (partner: { id: string; name: string }) => void; onClose: () => void;
}) {
  const [text, setText] = useState('');
  const [area, setArea] = useState<'tour' | 'all'>(destinationId ? 'tour' : 'all');
  const q = useSettled(text.trim());
  const place = area === 'tour' && destinationId ? destinationId : undefined;
  const query = useQuery({ queryKey: ['me', 'work', 'operations', 'suppliers-for', role, place ?? 'all', q], queryFn: () => findSuppliers(role, place, q) });
  const noun = NOUN[role] ?? NOUN.other;
  return (
    <Sheet still open onClose={onClose} title="Choose a replacement">
      <SearchField value={text} onChange={setText} placeholder={`Search ${noun}`} />
      <ScrollView keyboardShouldPersistTaps="handled" style={{ marginTop: space.m, flexGrow: 0 }}>
        {!!destinationId && <Filters options={[{ value: 'tour', label: "Tour's area" }, { value: 'all', label: 'All areas' }]} value={area} onChange={setArea} />}
        <QueryView query={query}>
          {(found) => {
            const others = found.filter((p) => p.id !== current).sort((a, b) => (b.averageRating ?? 0) - (a.averageRating ?? 0));
            if (!others.length) return <Text center color="muted" style={{ paddingVertical: space.xl }}>{`No ${noun} ${q ? `match “${q}”` : 'listed'}${place ? " in this tour's area" : ''}.`}</Text>;
            return others.map((p) => (
              <ListRow
                key={p.id}
                title={p.name}
                text={[words(p.type), p.address?.city].filter(Boolean).join(', ')}
                end={<Text kind="small" color="muted">{p.averageRating > 0 ? `★ ${p.averageRating.toFixed(1)}` : 'New'}</Text>}
                onPress={() => onPick(p)}
              />
            ));
          }}
        </QueryView>
      </ScrollView>
    </Sheet>
  );
}
