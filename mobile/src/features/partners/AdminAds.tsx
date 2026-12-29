import { useQuery } from '@tanstack/react-query';
import type { AdPricing, Advertisement } from '@tourbnt/shared';
import { Image } from 'expo-image';
import { type Href, router, Stack, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Megaphone } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { type AdFilter, approveAd, getAd, getAdPricing, getAllAds, getBusiness, markAdPaid, rejectAd, setAdPricing } from '@/api/work/partners';
import { Filters, NumberField } from '@/components/form';
import { PagedList } from '@/components/PagedList';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Button, Card, Empty, Field, Notice, Screen, styles } from '@/components/ui';
import { useAct } from '@/components/work';
import { day, words } from '@/lib/format';
import { radius, space, useTheme } from '@/theme';
import { AdPills, AdStatsView, AdWhereView } from './AdParts';
import { FormSheet } from './FormSheet';
import { ADS, SUMMARY } from './keys';
import { adPlan, grouped, price } from './logic';

const FILTERS: { value: AdFilter; label: string }[] = [
  { value: 'pending', label: 'To review' }, { value: 'unpaid', label: 'Not paid' }, { value: 'active', label: 'Live' },
  { value: 'ended', label: 'Ended' }, { value: 'rejected', label: 'Rejected' }, { value: 'all', label: 'All' },
];

export function AdminAds() {
  const [filter, setFilter] = useState<AdFilter>('pending');
  const [editing, setEditing] = useState(false);
  const pricing = useQuery({ queryKey: [...ADS, 'pricing'], queryFn: getAdPricing });
  return (
    <>
      <PagedList
        queryKey={[...ADS, 'all', filter]}
        load={(page, signal) => getAllAds(filter, page, signal)}
        header={() => (
          <View style={{ gap: space.l, paddingBottom: space.l }}>
            <Filters options={FILTERS} value={filter} onChange={setFilter} />
            {pricing.data && (
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text kind="label">Prices for new campaigns</Text>
                  <Text kind="small" color="muted">{price(pricing.data.monthlyPrice)} a month, {price(pricing.data.pricePer100Views)} for 100 views</Text>
                </View>
                <Button kind="soft" title="Change" onPress={() => setEditing(true)} />
              </View>
            )}
          </View>
        )}
        empty={<Empty icon={Megaphone} title={filter === 'pending' ? 'Nothing to review' : 'No campaigns here'} />}
        render={(ad) => (
          <Card>
            <Pressable accessibilityRole="button" accessibilityLabel={`Open ${ad.title}`} onPress={() => router.push(`/work/ads/${ad.id}` as Href)} style={({ pressed }) => ({ gap: space.s, opacity: pressed ? 0.7 : 1 })}>
              <AdSummary ad={ad} />
              {!!ad.business && <Text kind="small" color="muted">{ad.business.name}, {words(ad.business.type).toLowerCase()}</Text>}
              <Text kind="label" color="primary">Results and where it shows</Text>
            </Pressable>
            <AdActions ad={ad} />
          </Card>
        )}
      />
      {editing && pricing.data && <PriceSheet pricing={pricing.data} onClose={() => setEditing(false)} />}
    </>
  );
}

function AdSummary({ ad }: { ad: Advertisement }) {
  const theme = useTheme();
  return (
    <>
      {!!ad.imageUrl && <Image source={ad.imageUrl} accessibilityLabel={ad.title} contentFit="cover" style={{ width: '100%', aspectRatio: 2.4, borderRadius: radius.s, backgroundColor: theme.sunken }} />}
      <Text kind="strong">{ad.title}</Text>
      <AdPills ad={ad} />
      {!!ad.description && <Text>{ad.description}</Text>}
      <Text kind="small" color="muted">{adPlan(ad)}</Text>
      <Text kind="small" color="muted">{grouped(ad.impressionCount)} views, {grouped(ad.clickCount)} clicks</Text>
      {!!ad.rejectionReason && <Text kind="small" color="danger">Rejected: {ad.rejectionReason}</Text>}
    </>
  );
}

function AdActions({ ad }: { ad: Advertisement }) {
  const act = useAct(ADS, SUMMARY);
  const [busy, setBusy] = useState<'approve' | 'pay' | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const run = (name: 'approve' | 'pay', work: () => Promise<unknown>) => async () => {
    setBusy(name);
    await act(work);
    setBusy(null);
  };
  const rejected = ad.approvalStatus === 'rejected';
  return (
    <View style={{ gap: space.s }}>
      <Text kind="small" color="primary" accessibilityRole="link" onPress={() => void WebBrowser.openBrowserAsync(ad.ctaUrl)} style={{ paddingVertical: space.s }}>
        {ad.ctaLabel || 'Learn more'}: {ad.ctaUrl}
      </Text>
      {ad.approvalStatus !== 'approved' && <Button title="Approve" busy={busy === 'approve'} disabled={busy === 'pay'} onPress={() => void run('approve', () => approveAd(ad.id))()} />}
      {!ad.isPaid && !rejected && (
        <Button kind="soft" title={ad.priceAmount > 0 ? `Mark paid, ${price(ad.priceAmount, ad.currency)}` : "Mark paid at today's price"} busy={busy === 'pay'} disabled={busy === 'approve'} onPress={() => void run('pay', () => markAdPaid(ad.id))()} />
      )}
      {!rejected && <Button kind="danger" title="Reject" disabled={!!busy} onPress={() => setRejecting(true)} />}
      {rejecting && <RejectSheet ad={ad} onClose={() => setRejecting(false)} />}
    </View>
  );
}

function RejectSheet({ ad, onClose }: { ad: Advertisement; onClose: () => void }) {
  const [reason, setReason] = useState('');
  return (
    <FormSheet title={`Reject ${ad.title}?`} onClose={onClose} action="Reject this ad" danger ready={reason.trim() !== ''} keys={[ADS, SUMMARY]} onSubmit={async () => { await rejectAd(ad.id, reason.trim()); }}>
      <Field multiline label="Reason" value={reason} onChangeText={setReason} hint="The business reads this." />
    </FormSheet>
  );
}

function PriceSheet({ pricing, onClose }: { pricing: AdPricing; onClose: () => void }) {
  const [monthly, setMonthly] = useState<number | null>(pricing.monthlyPrice);
  const [views, setViews] = useState<number | null>(pricing.pricePer100Views);
  return (
    <FormSheet
      title="Prices for new campaigns"
      onClose={onClose}
      action="Save prices"
      ready={monthly !== null && views !== null}
      keys={[[...ADS, 'pricing']]}
      onSubmit={async () => { await setAdPricing({ monthlyPrice: monthly!, pricePer100Views: views! }); }}
    >
      <NumberField whole label="One month" prefix="Rs" value={monthly} onChange={setMonthly} />
      <NumberField whole label="100 views" prefix="Rs" value={views} onChange={setViews} hint={views !== null ? `10,000 views then cost ${price(views * 100)}.` : undefined} />
      <Notice>{`Campaigns that were already sent in keep their price.${pricing.updatedAt ? ` Last changed on ${day(pricing.updatedAt)}.` : ''}`}</Notice>
    </FormSheet>
  );
}

export function AdminAd() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useQuery({ queryKey: [...ADS, 'one', id], queryFn: () => getAd(id) });
  const owner = query.data?.businessPartnerId;
  const business = useQuery({ queryKey: [...ADS, 'business', owner], queryFn: () => getBusiness(owner!), enabled: !!owner });
  return (
    <Screen onRefresh={query.refetch}>
      <QueryView query={query}>
        {(ad) => (
          <>
            <Stack.Screen options={{ title: ad.title }} />
            <Card>
              <AdSummary ad={ad} />
              {business.data && <Text kind="small" color="muted">{business.data.name}, {words(business.data.type).toLowerCase()}</Text>}
              <AdActions ad={ad} />
            </Card>
            <AdStatsView id={id} />
            <AdWhereView id={id} />
          </>
        )}
      </QueryView>
    </Screen>
  );
}
