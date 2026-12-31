import type { UseQueryResult } from '@tanstack/react-query';
import { type Href, router } from 'expo-router';
import { Building2 } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import type { BookingBrief, DashboardHomeSummary, PartnerSummary } from '@/api/work/common';
import { ListRow } from '@/components/ListRow';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Card, Empty, Notice, SectionTitle } from '@/components/ui';
import { Stats, StatusPill } from '@/components/work';
import type { BusinessType } from '@/lib/access';
import { count, day, money, moment, plural } from '@/lib/format';

const go = (path: string) => () => router.push(path as Href);
/** Whole dollars, as on the website: this is an overview. */
const round = (amount: number) => money(Math.round(amount));
const warnIf = (n: number) => (n ? 'warn' : 'calm') as 'warn' | 'calm';

function List({ title, action, path, empty, children }: { title: string; action: string; path: string; empty: string; children: ReactNode[] }) {
  return (
    <View>
      <SectionTitle title={title} action={action} onAction={go(path)} />
      {children.length ? children : <Text color="muted">{empty}</Text>}
    </View>
  );
}

const RecentBookings = ({ list }: { list: BookingBrief[] }) => (
  <List title="Recent bookings" action="See all" path="/work/tours/bookings" empty="No bookings yet.">
    {list.map((b) => (
      <ListRow key={b.id} title={b.tourTitle} text={`${b.contactName} · ${round(b.total)} · ${day(b.departureDate)}`} end={<StatusPill status={b.status} />} onPress={go(`/work/tours/bookings/${b.id}`)} />
    ))}
  </List>
);

const PARTNER: Record<BusinessType, { label: string; path: string; units?: string }> = {
  hotel: { label: 'Hotel', path: '/work/hotels', units: 'Rooms' },
  guesthouse: { label: 'Guesthouse', path: '/work/hotels', units: 'Rooms' },
  restaurant: { label: 'Restaurant', path: '/work/restaurants', units: 'Seats' },
  guide: { label: 'Guide', path: '/work/guides' },
  transport: { label: 'Transport', path: '/work/logistics', units: 'Vehicles' },
  advertiser: { label: 'Advertiser', path: '/work/advertising' },
};

function Partner({ p }: { p: PartnerSummary }) {
  const { label, path, units } = PARTNER[p.type];
  const waiting = p.requests.pending + p.requests.countered;
  const lost = p.requests.declined + p.requests.expired;
  return (
    <>
      <Card style={{ paddingVertical: 4 }}>
        <ListRow plain icon={Building2} title={p.name} text={p.isActive ? label : `${label}, not active`} end={<StatusPill status={p.approvalStatus} />} onPress={go(path)} />
      </Card>
      {p.approvalStatus === 'pending' && <Notice tone="warn">Your listing is waiting for approval. You get a message as soon as it has been checked.</Notice>}
      {p.approvalStatus === 'rejected' && <Notice tone="bad">{`Your listing was not approved${p.rejectionReason ? `: ${p.rejectionReason}` : '.'} Change it and send it in again.`}</Notice>}
      {p.type === 'advertiser' ? (
        <Stats items={[
          { label: 'Active campaigns', value: p.ads.active, hint: `${p.ads.total} in total, ${p.ads.pending} to be approved`, onPress: go(path) },
          { label: 'Views', value: count(p.ads.impressions) },
          { label: 'Clicks', value: count(p.ads.clicks) },
          { label: 'Clicks per view', value: `${p.ads.ctr}%`, tone: p.ads.ctr >= 3 ? 'good' : 'calm' },
        ]} />
      ) : (
        <>
          <Stats items={[
            { label: 'Waiting for your answer', value: waiting, hint: `${p.requests.pending} new, ${p.requests.countered} countered`, tone: warnIf(waiting), onPress: go(path) },
            { label: 'On hold', value: p.requests.held, hint: 'Confirm before the hold ends', tone: warnIf(p.requests.held), onPress: go(path) },
            { label: 'Confirmed', value: p.requests.confirmed, hint: `${p.requests.upcomingConfirmed} in the next 30 days`, tone: 'good' },
            { label: 'Declined or expired', value: lost, tone: lost ? 'bad' : 'calm' },
            ...(units ? [{ label: units, value: count(p.inventory.totalUnits), hint: plural(p.inventory.types, 'type'), onPress: go(path) }] : []),
            { label: 'Rating', value: p.reviewCount ? `${p.averageRating} / 5` : '–', hint: `${plural(p.reviewCount, 'review')}${p.pendingReviews ? `, ${p.pendingReviews} to check` : ''}` },
          ]} />
          <List title="Requests waiting for you" action="Answer" path={path} empty="Nothing waiting. You are up to date.">
            {p.nextRequests.map((r) => (
              <ListRow
                key={r.id}
                title={r.tourTitle}
                text={[
                  [day(r.serviceDate), r.serviceTime, r.unitsRequested ? `${r.unitsRequested} ${units?.toLowerCase() ?? 'requested'}` : null].filter(Boolean).join(' · '),
                  r.status === 'pending' && r.respondByAt ? `Answer by ${moment(r.respondByAt)}` : r.status === 'held' && r.holdExpiresAt ? `Hold ends ${moment(r.holdExpiresAt)}` : null,
                ].filter(Boolean).join('\n')}
                end={<StatusPill status={r.status} />}
                onPress={go(path)}
              />
            ))}
          </List>
        </>
      )}
    </>
  );
}

function Partners({ list, title }: { list: PartnerSummary[]; title?: string }) {
  if (!list.length) return <Empty icon={Building2} title="No business yet" text="No business listing is linked to your account." action="Add your business" onAction={go('/apply-partner')} />;
  return (
    <>
      {title && <SectionTitle title={title} />}
      {list.map((p) => <Partner key={p.id} p={p} />)}
    </>
  );
}

/** The figures an admin, a tour operator or a partner business starts the day with. */
export function WorkHome({ query }: { query: UseQueryResult<DashboardHomeSummary> }) {
  return (
    <QueryView query={query}>
      {(d) => {
        if (d.kind === 'partner') return <Partners list={d.partners} />;
        if (d.kind === 'seller') {
          return (
            <>
              <SectionTitle title={d.bookings.pending + d.reviews.pending + d.openEnquiries ? 'Needs your attention' : 'All clear for now'} />
              <Stats items={[
                { label: 'Bookings to confirm', value: d.bookings.pending, tone: warnIf(d.bookings.pending), onPress: go('/work/tours/bookings') },
                { label: 'Reviews to check', value: d.reviews.pending, tone: warnIf(d.reviews.pending), onPress: go('/work/tours/reviews') },
                { label: 'Open enquiries', value: d.openEnquiries, tone: warnIf(d.openEnquiries), onPress: go('/work/message') },
              ]} />
              <SectionTitle title="Your business" />
              <Stats items={[
                { label: 'Tours', value: d.tours.total, hint: `${d.tours.published} published, ${d.tours.draft} draft`, onPress: go('/work/tours') },
                { label: 'Bookings', value: count(d.bookings.total), hint: `${d.bookings.confirmed} confirmed, ${d.bookings.upcoming} leave within 30 days`, onPress: go('/work/tours/bookings') },
                { label: 'Revenue', value: round(d.bookings.revenue), hint: `${round(d.bookings.collected)} collected`, onPress: go('/work/earnings') },
                { label: 'Rating', value: d.reviews.approved ? `${d.reviews.average} / 5` : '–', hint: `${plural(d.reviews.approved, 'review')}, ${count(d.tours.views)} tour views` },
              ]} />
              <List title="Next departures" action="Bookings" path="/work/tours/bookings" empty="No departures coming up.">
                {d.upcomingDepartures.map((u) => (
                  <ListRow key={`${u.tourId}-${u.departure}`} title={u.title} text={`${day(u.departure)} · ${plural(u.bookings, 'booking')}, ${plural(u.pax, 'traveller')}`} onPress={go('/work/tours/bookings')} />
                ))}
              </List>
              <RecentBookings list={d.recentBookings} />
              {d.partners.length > 0 && <Partners list={d.partners} title="Your business listings" />}
            </>
          );
        }
        return (
          <>
            <SectionTitle title={d.pendingApplications.total + d.pendingReviews + d.ads.pending + d.supplierRequests.problems + (d.payoutsDue ?? 0) ? 'Needs your attention' : 'All clear for now'} />
            <Stats items={[
              { label: 'Applications', value: d.pendingApplications.total, hint: `${d.pendingApplications.sellers} operators, ${d.pendingApplications.partners} businesses`, tone: warnIf(d.pendingApplications.total), onPress: go('/work/users/seller-applications') },
              { label: 'Reviews to check', value: d.pendingReviews, tone: warnIf(d.pendingReviews), onPress: go('/work/tours/reviews') },
              { label: 'Ads to approve', value: d.ads.pending, hint: `${d.ads.active} live`, tone: warnIf(d.ads.pending), onPress: go('/work/ads') },
              { label: 'Supplier problems', value: d.supplierRequests.problems, hint: `${d.supplierRequests.open} requests open`, tone: d.supplierRequests.problems ? 'bad' : 'calm', onPress: go('/work/operations') },
              { label: 'Operators to pay', value: d.payoutsDue ?? 0, hint: 'Paid trips that are over', tone: warnIf(d.payoutsDue ?? 0), onPress: go('/work/payouts') },
            ]} />
            <SectionTitle title="TourBnT today" />
            <Stats items={[
              { label: 'Users', value: count(d.users.total), hint: `${count(d.users.customers)} travellers, ${count(d.users.sellers)} operators, ${count(d.users.partners)} partners`, onPress: go('/work/users') },
              { label: 'Tours', value: count(d.tours.total), hint: `${d.tours.published} published, ${d.tours.draft} draft`, onPress: go('/work/tours') },
              { label: 'Bookings', value: count(d.bookings.total), hint: `${d.bookings.pending} pending, ${d.bookings.upcoming} leave within 30 days`, onPress: go('/work/tours/bookings') },
              { label: 'Revenue', value: round(d.bookings.revenue), hint: `${round(d.bookings.collected)} collected`, onPress: go('/work/payouts') },
            ]} />
            <List title="Latest applications" action="See all" path="/work/users/seller-applications" empty="No applications waiting.">
              {d.latestApplications.map((a) => <ListRow key={a.id} title={a.name} text={`${a.type.charAt(0).toUpperCase()}${a.type.slice(1)} · applied ${day(a.submittedAt)}`} end={<StatusPill status="pending" />} onPress={go('/work/users/seller-applications')} />)}
            </List>
            <RecentBookings list={d.recentBookings} />
          </>
        );
      }}
    </QueryView>
  );
}
