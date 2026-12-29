import { useQuery } from '@tanstack/react-query';
import type { Advertisement } from '@tourbnt/shared';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Megaphone, Pause, Play } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { getMyAds, switchAd, targetAd } from '@/api/work/partners';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Button, Card, Empty, Notice, Screen, SectionTitle } from '@/components/ui';
import { Lines, useAct } from '@/components/work';
import { space } from '@/theme';
import { AdPills, AdStatsView, AdWhereView, TargetFields } from './AdParts';
import { FormSheet } from './FormSheet';
import { ADS, SUMMARY } from './keys';
import { adPlan, price } from './logic';

/** One of your own campaigns: results, who sees it, pause and resume. */
export function AdDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useQuery({ queryKey: [...ADS, 'mine'], queryFn: getMyAds });
  return (
    <Screen onRefresh={query.refetch}>
      <QueryView query={query}>
        {(ads) => {
          const ad = ads.find((a) => a.id === id);
          return ad ? <Campaign ad={ad} /> : <Empty icon={Megaphone} title="Not available any more" />;
        }}
      </QueryView>
    </Screen>
  );
}

function Campaign({ ad }: { ad: Advertisement }) {
  const act = useAct(ADS, SUMMARY);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const paused = ad.campaignStatus !== 'active';
  const canSwitch = ad.approvalStatus === 'approved' && ad.isPaid && ad.campaignStatus !== 'ended';
  const flip = async () => {
    setBusy(true);
    await act(() => switchAd(ad.id, paused ? 'active' : 'paused'));
    setBusy(false);
  };
  return (
    <>
      <Stack.Screen options={{ title: ad.title }} />
      <View style={{ gap: space.s }}>
        <AdPills ad={ad} />
        <Text>{adPlan(ad)}</Text>
      </View>
      {!!ad.rejectionReason && <Notice tone="bad">{`Rejected: ${ad.rejectionReason}`}</Notice>}
      {ad.approvalStatus === 'approved' && !ad.isPaid && <Notice tone="warn">{`Approved. Pay ${price(ad.priceAmount, ad.currency)} to go live. We confirm your payment.`}</Notice>}
      {canSwitch && <Button kind="soft" icon={paused ? Play : Pause} title={paused ? 'Resume' : 'Pause'} busy={busy} onPress={() => void flip()} />}
      <AdStatsView id={ad.id} />
      <View style={{ gap: space.s }}>
        <SectionTitle title="Who sees it" action="Change" onAction={() => setEditing(true)} />
        <Card>
          <Lines rows={[
            ['Extra places', ad.targets?.destinations.filter((d) => d.id !== ad.business?.destinationId).map((d) => d.name).join(', ') || 'None'],
            ['Tour types', ad.targets?.categories.map((c) => c.name).join(', ') || 'Any'],
          ]} />
        </Card>
      </View>
      <AdWhereView id={ad.id} />
      {editing && <TargetSheet ad={ad} onClose={() => setEditing(false)} />}
    </>
  );
}

function TargetSheet({ ad, onClose }: { ad: Advertisement; onClose: () => void }) {
  const [places, setPlaces] = useState(ad.targets?.destinations.map((d) => d.id) ?? []);
  const [types, setTypes] = useState(ad.targets?.categories.map((c) => c.id) ?? []);
  return (
    <FormSheet title="Who sees it" onClose={onClose} action="Save" keys={[ADS]} onSubmit={async () => { await targetAd(ad.id, types, places); }}>
      <TargetFields home={ad.business?.destinationId} places={places} types={types} onPlaces={setPlaces} onTypes={setTypes} />
    </FormSheet>
  );
}
