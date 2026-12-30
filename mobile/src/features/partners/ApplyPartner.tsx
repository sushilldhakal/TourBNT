import { useQuery } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { Store } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { type BusinessPartner, getMyBusinesses } from '@/api/work/common';
import { applyAsBusiness } from '@/api/work/partners';
import { Select, Toggle } from '@/components/form';
import { SignInFirst } from '@/components/SignInFirst';
import { Text } from '@/components/Text';
import { Button, Card, Field, Loading, Notice, Screen, SectionTitle, styles } from '@/components/ui';
import { StatusPill } from '@/components/work';
import type { BusinessType } from '@/lib/access';
import { day, isEmail } from '@/lib/format';
import { appendFile, type LocalFile } from '@/lib/upload';
import { useSession } from '@/store/session';
import { space } from '@/theme';
import { PaperField } from './FileFields';
import { useSubmit } from './FormSheet';
import { MINE, SUMMARY } from './keys';
import { KINDS } from './logic';
import { PAPERS } from './papers';
import { PlaceSelect } from './PlaceSelect';

const TYPES: { value: BusinessType; label: string; text: string }[] = [
  { value: 'guide', label: 'Tour guide', text: 'Lead treks, tours and local experiences' },
  { value: 'hotel', label: 'Hotel', text: 'Rooms for travellers' },
  { value: 'guesthouse', label: 'Guesthouse', text: 'Local, homestay-style rooms' },
  { value: 'restaurant', label: 'Restaurant', text: 'Meals for travellers nearby' },
  { value: 'transport', label: 'Transport', text: 'Vehicles, drivers and routes' },
  { value: 'advertiser', label: 'Advertiser', text: 'Show gear, services or products to travellers' },
];
const NEXT = [
  'Our team checks your papers and your profile.',
  'Once approved, your business gets its own work screen in this app.',
  'Tour operators can add you to their tours, and travellers can review you.',
  'Advertisers can start campaigns.',
];

/** Lists a business on TourBNT: a guide, a hotel, a restaurant and so on. */
export function ApplyPartner() {
  const { ready, user } = useSession();
  const query = useQuery({ queryKey: MINE, queryFn: getMyBusinesses, enabled: !!user });
  const [again, setAgain] = useState<BusinessPartner | null>(null);
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const title = <Stack.Screen options={{ title: 'List your business' }} />;
  if (!ready || query.isLoading) return <Screen>{title}<Loading /></Screen>;
  if (!user) {
    return <Screen>{title}<SignInFirst icon={Store} title="Sign in to apply" text="You need an account to list your business." /></Screen>;
  }
  const mine = query.data ?? [];
  if (!mine.length || open) {
    return (
      <>
        {title}
        <Form
          key={again?.id ?? 'new'}
          from={again}
          defaults={{ email: user.email, phone: user.phone ?? '' }}
          onSent={() => {
            setOpen(false);
            setAgain(null);
            setSent(true);
          }}
        />
      </>
    );
  }
  const start = (business: BusinessPartner | null) => {
    setAgain(business);
    setOpen(true);
    setSent(false);
  };
  return (
    <Screen onRefresh={query.refetch}>
      {title}
      {sent && <Notice tone="good">Your application is sent. You get a message once our team has checked it.</Notice>}
      <SectionTitle title="Your businesses" />
      {mine.map((b) => (
        <Card key={b.id}>
          <View style={styles.row}>
            <Text kind="strong" style={{ flex: 1 }}>{b.name}</Text>
            <StatusPill status={b.approvalStatus} />
          </View>
          <Text kind="small" color="muted">{KINDS[b.type].label}{b.createdAt ? `, sent in on ${day(b.createdAt)}` : ''}</Text>
          {b.approvalStatus === 'pending' && <Text>We are checking it. There is nothing you have to do.</Text>}
          {b.approvalStatus === 'rejected' && (
            <>
              <Notice tone="bad">{b.rejectionReason ? `Not approved: ${b.rejectionReason}` : 'This application was not approved.'}</Notice>
              <Button kind="soft" title="Apply again" onPress={() => start(b)} />
            </>
          )}
        </Card>
      ))}
      <Button kind="soft" title="Add another business" onPress={() => start(null)} />
    </Screen>
  );
}

function Form({ from, defaults, onSent }: { from: BusinessPartner | null; defaults: { email: string; phone: string }; onSent: () => void }) {
  const [type, setType] = useState<BusinessType | null>(from?.type ?? null);
  const [form, setForm] = useState({
    name: from?.name ?? '', email: from?.email || defaults.email, phone: from?.phone || defaults.phone, website: from?.website ?? '', description: from?.description ?? '',
    address: from?.address?.address ?? '', city: from?.address?.city ?? '', country: from?.address?.country || 'Nepal',
  });
  const [place, setPlace] = useState(from?.destinationId ?? null);
  const [files, setFiles] = useState<Record<string, LocalFile[]>>({});
  const [agree, setAgree] = useState(false);
  const { busy, error, submit } = useSubmit(MINE, SUMMARY);
  const field = (name: keyof typeof form) => ({ value: form[name], onChangeText: (text: string) => setForm({ ...form, [name]: text }) });

  const missing = [!type && 'type of business', !form.name.trim() && 'name', !isEmail(form.email) && 'email', !form.phone.trim() && 'phone', !form.description.trim() && 'description', !place && type !== 'advertiser' && 'destination', !agree && 'agreement'].filter(Boolean);
  const send = async () => {
    const done = await submit(async () => {
      const { address, city, country, ...plain } = form;
      const data = new FormData();
      data.append('type', type!);
      for (const [key, value] of Object.entries(plain)) data.append(key, value.trim());
      if (place) data.append('destinationId', place);
      data.append('address', JSON.stringify({ address, city, country }));
      for (const [name, list] of Object.entries(files)) for (const file of list) await appendFile(data, name, file);
      await applyAsBusiness(data);
    });
    if (done) onSent();
  };

  return (
    <Screen
      footer={(
        <>
          {error && <Notice tone="bad">{error}</Notice>}
          {missing.length > 0 && <Text kind="small" color="muted" center>Still needed: {missing.join(', ')}</Text>}
          <Button title="Send application" busy={busy} disabled={missing.length > 0} onPress={() => void send()} />
        </>
      )}
    >
      <Text color="muted">Get listed, be part of tours, and be reviewed by travellers.</Text>
      <Select label="Type of business" options={TYPES} value={type} onChange={setType} />
      <Field label="Name of the business" {...field('name')} />
      <Field multiline label="About your business" {...field('description')} placeholder="What do you offer, and what do travellers like about it?" />
      <PlaceSelect canSuggest label={type === 'advertiser' ? 'Destination (optional)' : 'Destination'} value={place} onChange={setPlace} />

      <SectionTitle title="Contact" />
      <Field label="Email" {...field('email')} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
      <Field label="Phone" {...field('phone')} keyboardType="phone-pad" />
      <Field label="Website (optional)" {...field('website')} keyboardType="url" autoCapitalize="none" autoCorrect={false} placeholder="https://" />
      <Field label="Street (optional)" {...field('address')} />
      <Field label="City (optional)" {...field('city')} />
      <Field label="Country (optional)" {...field('country')} />

      <SectionTitle title="Papers" />
      <Text kind="small" color="muted">JPG, PNG or PDF, up to 10 MB each. Papers make the check faster. Only our team sees them.</Text>
      {PAPERS.map((p) => <PaperField key={p.name} label={p.label} max={3} files={files[p.name] ?? []} onChange={(list) => setFiles({ ...files, [p.name]: list })} />)}

      <SectionTitle title="What happens next" />
      <View style={{ gap: space.xs }}>{NEXT.map((text, i) => <Text key={text}>{i + 1}. {text}</Text>)}</View>
      <Toggle label="I agree to the terms and conditions" text="Our team checks every application." value={agree} onChange={setAgree} />
      <Button kind="plain" title="Do you organise tours yourself? Apply as a tour operator" onPress={() => router.push('/apply-seller')} />
    </Screen>
  );
}
