import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Store } from 'lucide-react-native';
import { type ReactElement, useState } from 'react';
import { View } from 'react-native';
import { type BusinessPartner, getMyBusinesses, getSummary } from '@/api/work/common';
import { Select } from '@/components/form';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Button, Empty, Notice, Rating, Screen, styles } from '@/components/ui';
import { StatusPill } from '@/components/work';
import type { BusinessType } from '@/lib/access';
import { count } from '@/lib/format';
import { space } from '@/theme';
import { AdsTab } from './AdsTab';
import { CapacityTab } from './Capacity';
import { MINE, SUMMARY } from './keys';
import { KINDS } from './logic';
import { OpenDatesTab } from './OpenDates';
import { ProfileTab } from './Profile';
import { RequestsTab } from './Requests';
import { ReviewsTab } from './Reviews';
import { type Tab, Tabs } from './Tabs';
import { VisibilityTab } from './Visibility';
import { WithdrawalNotice } from './Withdrawal';

export interface TabProps {
  business: BusinessPartner;
  /** The name, notices and tabs: every tab shows them on top of its own scrolling content. */
  head: ReactElement;
}

const PARTS = { requests: RequestsTab, dates: OpenDatesTab, capacity: CapacityTab, reviews: ReviewsTab, ads: AdsTab, visibility: VisibilityTab, profile: ProfileTab };
type Part = keyof typeof PARTS;

const partsOf = (type: BusinessType, waiting: number): Tab<Part>[] =>
  type === 'advertiser'
    ? [{ value: 'ads', label: 'Campaigns' }, { value: 'visibility', label: 'Visibility' }, { value: 'profile', label: 'Profile' }]
    : [
      { value: 'requests', label: 'Requests', count: waiting },
      { value: 'dates', label: 'Open dates' },
      { value: 'capacity', label: KINDS[type].tab },
      { value: 'reviews', label: 'Reviews' },
      { value: 'profile', label: 'Profile' },
    ];

/** One business at a time: its requests, capacity, reviews and listing. */
export function Workspace({ types, name }: { types: BusinessType[]; name: string }) {
  const params = useLocalSearchParams<{ business?: string; tab?: string }>();
  const [chosen, setChosen] = useState(params.business);
  const [part, setPart] = useState(params.tab as Part | undefined);
  const query = useQuery({ queryKey: MINE, queryFn: getMyBusinesses });
  const summary = useQuery({ queryKey: SUMMARY, queryFn: getSummary });

  if (!query.data) return <Screen><QueryView query={query}>{() => null}</QueryView></Screen>;
  const mine = query.data.filter((b) => types.includes(b.type));
  const business = mine.find((b) => b.id === chosen) ?? mine.find((b) => b.approvalStatus === 'approved') ?? mine[0];
  if (!business) {
    return (
      <Screen onRefresh={query.refetch}>
        <Empty icon={Store} title={`No ${name} yet`} text="Send in your business. Once it is approved, its requests and calendar are here." action="Add your business" onAction={() => router.push('/apply-partner')} />
      </Screen>
    );
  }

  const partners = summary.data && summary.data.kind !== 'admin' ? summary.data.partners : [];
  const tabs = partsOf(business.type, partners.find((p) => p.id === business.id)?.requests.pending ?? 0);
  const current = tabs.find((t) => t.value === part)?.value ?? tabs[0].value;
  const Content = PARTS[current];
  const advertiser = business.type === 'advertiser';

  const head = (
    <View style={{ gap: space.m }}>
      {mine.length > 1 && (
        <Select
          label="Business"
          options={mine.map((b) => ({ value: b.id, label: b.name, text: `${KINDS[b.type].label}, ${b.approvalStatus}` }))}
          value={business.id}
          onChange={setChosen}
        />
      )}
      <View>
        <View style={styles.row}>
          <Text kind="heading" style={{ flex: 1 }}>{business.name}</Text>
          <StatusPill status={business.approvalStatus} />
        </View>
        <View style={[styles.row, { flexWrap: 'wrap' }]}>
          <Text kind="small" color="muted">{KINDS[business.type].label}</Text>
          {!advertiser && <Rating value={business.averageRating} count={business.approvedReviewCount} />}
          <Text kind="small" color="muted">{count(business.views)} profile views</Text>
        </View>
      </View>
      {business.approvalStatus === 'rejected' && (
        <>
          <Notice tone="bad">{`Not approved${business.rejectionReason ? `: ${business.rejectionReason}` : '.'}`}</Notice>
          <Button kind="soft" title="Apply again" onPress={() => router.push('/apply-partner')} />
        </>
      )}
      {business.approvalStatus === 'pending' && business.approvalHoldReason !== 'insufficient_withdrawal_evidence' && (
        <Notice tone="warn">Your application is being checked. You get a message once it is approved.</Notice>
      )}
      {!advertiser && <WithdrawalNotice business={business.id} />}
      <Tabs tabs={tabs} value={current} onChange={setPart} />
    </View>
  );
  // A new key per business, so half-written forms never move to another one.
  return <Content key={business.id} business={business} head={head} />;
}
