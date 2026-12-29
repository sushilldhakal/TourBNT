import { addIsoDays, localIsoDate } from '@tourbnt/shared';
import { useQuery } from '@tanstack/react-query';
import { Search, SearchX, SlidersHorizontal } from 'lucide-react-native';
import { useDeferredValue, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Api from '@/api';
import type { TourFilters } from '@/api';
import { PagedList } from '@/components/PagedList';
import { Text } from '@/components/Text';
import { TourCard } from '@/components/TourCard';
import { Button, Chip, Empty, Field, MAX_WIDTH, styles } from '@/components/ui';
import { shiftMonth } from '@/lib/departures';
import { monthName, plural } from '@/lib/format';
import { space, useTheme } from '@/theme';

const PRICES: [string, Pick<TourFilters, 'minPrice' | 'maxPrice'>][] = [
  ['Under $200', { maxPrice: 200 }],
  ['$200 – $500', { minPrice: 200, maxPrice: 500 }],
  ['$500 – $1,000', { minPrice: 500, maxPrice: 1000 }],
  ['Over $1,000', { minPrice: 1000 }],
];

function Choices<T>({ title, options, value, onChange }: { title: string; options: { label: string; value: T }[]; value: T | undefined; onChange: (v: T | undefined) => void }) {
  if (!options.length) return null;
  return (
    <View style={{ gap: space.s }}>
      <Text kind="strong">{title}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.s }}>
        {options.map((o) => <Chip key={String(o.value)} label={o.label} on={o.value === value} onPress={() => onChange(o.value === value ? undefined : o.value)} />)}
      </ScrollView>
    </View>
  );
}

export default function Explore() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const [keyword, setKeyword] = useState('');
  const [open, setOpen] = useState(false);
  const [destination, setDestination] = useState<string>();
  const [category, setCategory] = useState<string>();
  const [price, setPrice] = useState<number>();
  const [month, setMonth] = useState<string>();
  const destinations = useQuery({ queryKey: ['destinations'], queryFn: () => Api.getDestinations() });
  const categories = useQuery({ queryKey: ['categories'], queryFn: () => Api.getCategories() });

  useEffect(() => {
    const timer = setTimeout(() => setKeyword(text.trim()), 350);
    return () => clearTimeout(timer);
  }, [text]);

  const today = localIsoDate();
  const months = Array.from({ length: 12 }, (_, i) => shiftMonth(today.slice(0, 7), i));
  const filters = useDeferredValue<TourFilters>({
    keyword: keyword || undefined,
    destination,
    category,
    ...(price === undefined ? {} : PRICES[price][1]),
    ...(month ? { startDate: month === today.slice(0, 7) ? today : `${month}-01`, endDate: addIsoDays(`${shiftMonth(month, 1)}-01`, -1) } : {}),
  });
  const count = [destination, category, price, month].filter((v) => v !== undefined).length;
  const clear = () => {
    setDestination(undefined);
    setCategory(undefined);
    setPrice(undefined);
    setMonth(undefined);
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top + space.m }}>
      <View style={{ width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', paddingHorizontal: space.l, gap: space.m, paddingBottom: space.s }}>
        <Text kind="title">Explore tours</Text>
        <Field label="Search" value={text} onChangeText={setText} placeholder="Everest, safari, 3 days…" returnKeyType="search" autoCorrect={false} clearButtonMode="while-editing" onSubmitEditing={() => setKeyword(text.trim())} />
        <View style={styles.row}>
          <Chip icon={SlidersHorizontal} label={count ? `Filters (${count})` : 'Filters'} on={open || count > 0} onPress={() => setOpen(!open)} />
          {count > 0 && <Chip label="Clear" onPress={clear} />}
        </View>
      </View>
      <PagedList
        queryKey={['tours', filters]}
        load={(page, signal) => Api.getTours(page, filters, signal)}
        render={(tour) => <TourCard tour={tour} wide />}
        header={(total) => (
          <View style={{ gap: space.l }}>
            {open && (
              <View style={{ gap: space.m }}>
                <Choices title="Month" value={month} onChange={setMonth} options={months.map((m) => ({ label: monthName(m), value: m }))} />
                <Choices title="Place" value={destination} onChange={setDestination} options={(destinations.data ?? []).map((d) => ({ label: d.name, value: d.id }))} />
                <Choices title="Kind of tour" value={category} onChange={setCategory} options={(categories.data ?? []).map((c) => ({ label: c.name, value: c.id }))} />
                <Choices title="Price" value={price} onChange={setPrice} options={PRICES.map(([label], value) => ({ label, value }))} />
                <Button title="Show tours" onPress={() => setOpen(false)} />
              </View>
            )}
            <Text kind="small" color="muted" accessibilityLiveRegion="polite">{total === undefined ? ' ' : plural(total, 'tour')}</Text>
          </View>
        )}
        empty={
          count || keyword
            ? <Empty icon={SearchX} title="No tours match" text="Try fewer filters or another word." action="Start over" onAction={() => { clear(); setText(''); setKeyword(''); }} />
            : <Empty icon={Search} title="No tours yet" text="New trips will show up here." />
        }
      />
    </View>
  );
}
