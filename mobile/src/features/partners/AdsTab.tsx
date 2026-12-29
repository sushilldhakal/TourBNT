import { useQuery } from '@tanstack/react-query';
import type { Advertisement } from '@tourbnt/shared';
import { type Href, router } from 'expo-router';
import { Megaphone, Plus } from 'lucide-react-native';
import { Pressable } from 'react-native';
import { getMyAds } from '@/api/work/partners';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Button, Card, Empty, Screen, SectionTitle } from '@/components/ui';
import { AdPills } from './AdParts';
import { ADS } from './keys';
import { adPlan, grouped, price } from './logic';
import type { TabProps } from './Workspace';

export function AdsTab({ business, head }: TabProps) {
  const query = useQuery({ queryKey: [...ADS, 'mine'], queryFn: getMyAds });
  const add = () => router.push({ pathname: '/work/advertising/new', params: { business: business.id } } as unknown as Href);
  return (
    <Screen onRefresh={query.refetch}>
      {head}
      <QueryView query={query}>
        {(all) => {
          const ads = all.filter((ad) => ad.businessPartnerId === business.id);
          if (!ads.length) return <Empty icon={Megaphone} title="No campaigns yet" text="Show your shop or service with tours that go to your town." action="New campaign" onAction={add} />;
          return (
            <>
              <Button icon={Plus} title="New campaign" onPress={add} />
              <SectionTitle title="Your campaigns" />
              {ads.map((ad) => <AdRow key={ad.id} ad={ad} />)}
            </>
          );
        }}
      </QueryView>
    </Screen>
  );
}

function AdRow({ ad }: { ad: Advertisement }) {
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push(`/work/advertising/${ad.id}` as Href)} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
      <Card>
        <Text kind="strong">{ad.title}</Text>
        <AdPills ad={ad} />
        <Text kind="small" color="muted">{adPlan(ad)}</Text>
        <Text>{grouped(ad.impressionCount)} views, {grouped(ad.clickCount)} clicks</Text>
        {ad.approvalStatus === 'approved' && !ad.isPaid && <Text kind="small" color="warn">Pay {price(ad.priceAmount, ad.currency)} to go live.</Text>}
        {!!ad.rejectionReason && <Text kind="small" color="danger">Rejected: {ad.rejectionReason}</Text>}
      </Card>
    </Pressable>
  );
}
