import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Tag, Trash2 } from 'lucide-react-native';
import { View } from 'react-native';
import * as Library from '@/api/work/library';
import { Toggle } from '@/components/form';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Card, Empty, Pill, Screen, styles } from '@/components/ui';
import { HeaderAdd, Lines, More, useAct, workScreen } from '@/components/work';
import { promoDiscount, promoStatus, promoUses } from '@/features/library/logic';
import { day, money, plural, today } from '@/lib/format';
import { space } from '@/theme';

const KEY = ['me', 'work', 'library', 'promo-codes'];
/** The day where the seller is; the stored times are the start and the end of that day. */
const localDay = (time: string) => day(today(new Date(time)));

function PromoCodes() {
  const query = useQuery({ queryKey: KEY, queryFn: Library.getPromoCodes });
  const act = useAct(KEY);
  const add = () => router.push('/work/tours/promo-codes/new');
  return (
    <Screen onRefresh={query.refetch}>
      <HeaderAdd label="New promo code" onPress={add} />
      <QueryView query={query}>
        {(codes) => codes.length ? codes.map((p) => {
          const { label, tone } = promoStatus(p);
          return (
            <Card key={p.id} style={{ gap: space.m }}>
              <View style={styles.row}>
                <Text kind="strong" selectable style={{ flex: 1 }}>{p.code}</Text>
                <View><Pill tone={tone} label={label} /></View>
                <More title={p.code} actions={[{
                  title: 'Delete', icon: Trash2, danger: true,
                  onPress: () => void act(() => Library.deletePromoCode(p.id), { title: `Delete ${p.code}?`, text: 'Nobody can use it any more. Bookings that already used it keep their discount.', action: 'Delete' }),
                }]} />
              </View>
              {!!p.description && <Text color="muted">{p.description}</Text>}
              <Lines rows={[
                ['Discount', promoDiscount(p)], ['Smallest booking', p.minBookingAmount != null && money(p.minBookingAmount)], ['Tours', p.tourIds ? `${plural(p.tourIds.length, 'chosen tour')} only` : 'All'],
                ['Used', promoUses(p)], ['Valid', `${p.startsAt ? localDay(p.startsAt) : 'Now'} to ${p.expiresAt ? localDay(p.expiresAt) : 'no end'}`],
              ]} />
              <Toggle label="Can be used" value={p.isActive} onChange={(on) => void act(() => Library.switchPromoCode(p.id, on))} />
            </Card>
          );
        }) : <Empty icon={Tag} title="No promo codes yet" text="Give travellers a code that takes something off the price of your tours." action="New promo code" onAction={add} />}
      </QueryView>
    </Screen>
  );
}

export default workScreen('/work/tours/promo-codes', 'Promo codes', PromoCodes);
