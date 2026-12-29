import { useQuery } from '@tanstack/react-query';
import { parseIsoDate } from '@tourbnt/shared';
import { router, Stack } from 'expo-router';
import { Building2, CircleCheck, Clock } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { type Account, applyAsSeller, getAccount } from '@/api/work/partners';
import { Select, Toggle } from '@/components/form';
import { QueryView } from '@/components/QueryView';
import { SignInFirst } from '@/components/SignInFirst';
import { Text } from '@/components/Text';
import { Button, Card, Empty, Field, Loading, Notice, Screen, SectionTitle } from '@/components/ui';
import { Lines } from '@/components/work';
import { day, today } from '@/lib/format';
import { appendFile, type LocalFile } from '@/lib/upload';
import { useSession } from '@/store/session';
import { radius, space, useTheme } from '@/theme';
import { PaperField } from './FileFields';
import { useFresh, useSubmit } from './FormSheet';
import { PARTNERS } from './keys';

const SELLER_TYPES = [
  { value: 'travel_agency', label: 'Travel agency' }, { value: 'guide', label: 'Guide' }, { value: 'hotel', label: 'Hotel' }, { value: 'guest_house', label: 'Guest house' },
  { value: 'restaurant_cafe', label: 'Restaurant or café' }, { value: 'transport', label: 'Transport' }, { value: 'advertisement_company', label: 'Advertising company' },
];
const COMPANY_TYPES = [
  { value: 'sole_proprietorship', label: 'Sole proprietorship' }, { value: 'partnership', label: 'Partnership' }, { value: 'private_limited', label: 'Private limited company' },
  { value: 'public_limited', label: 'Public limited company' }, { value: 'other', label: 'Other' },
];
const DOCUMENTS = [
  { name: 'businessRegistration', label: 'Business registration certificate', required: true },
  { name: 'taxRegistration', label: 'Tax registration (PAN or VAT)', required: true },
  { name: 'idVerification', label: "Owner's ID", hint: 'Citizenship or passport', required: true },
  { name: 'businessLicense', label: 'Licence to run tours' },
  { name: 'bankStatement', label: 'Bank statement or cancelled cheque', hint: 'Shows that the account is yours' },
  { name: 'businessInsurance', label: 'Business insurance' },
];
const STEPS = ['Company', 'Contact and bank', 'Papers'];
const NEEDED: Record<string, string>[] = [
  { companyName: 'company name', companyRegistrationNumber: 'registration number', companyType: 'company type', registrationDate: 'registration date', taxId: 'tax number', sellerType: 'what you do', businessDescription: 'description' },
  { contactPerson: 'contact person', phone: 'phone', address: 'street', city: 'city', country: 'country', bankName: 'bank', accountNumber: 'account number', accountHolderName: 'account holder' },
  {},
];
const ACCOUNT = [...PARTNERS, 'account'];

/** Asks to sell tours: for travel agencies and other tour operators. */
export function ApplySeller() {
  const { ready, user, refresh } = useSession();
  const query = useQuery({ queryKey: ACCOUNT, queryFn: getAccount, enabled: !!user });
  const fresh = useFresh(ACCOUNT);
  const title = <Stack.Screen options={{ title: 'Become a tour operator' }} />;
  if (!ready || (user && !fresh)) return <Screen>{title}<Loading /></Screen>;
  if (!user) return <Screen>{title}<SignInFirst icon={Building2} title="Sign in to apply" text="You need an account to sell tours." /></Screen>;
  const account = query.data;
  if (account && (!account.sellerStatus || account.sellerStatus === 'none' || account.sellerStatus === 'rejected') && account.roles !== 'seller' && account.roles !== 'admin') {
    return <>{title}<Form account={account} onSent={refresh} /></>;
  }
  return (
    <Screen onRefresh={query.refetch}>
      {title}
      <QueryView query={query}>
        {(a) => a.sellerStatus === 'pending' ? (
          <>
            <Empty icon={Clock} title="We are checking your application" text="You get a message once it is approved. You don't have to do anything." />
            <Card>
              <Lines rows={[
                ['Company', a.sellerInfo?.companyName],
                ['Registration number', a.sellerInfo?.companyRegistrationNumber],
                ['Sent in', a.sellerInfo?.appliedAt ? day(String(a.sellerInfo.appliedAt)) : null],
              ]} />
            </Card>
          </>
        ) : <Empty icon={CircleCheck} title="You can sell tours" text="Your account is approved. Add your tours from the work tab." action="Open my work" onAction={() => router.dismissTo('/dashboard')} />}
      </QueryView>
    </Screen>
  );
}

const textOf = (value: unknown) => (typeof value === 'string' ? value : '');

/** Older applications have types that can't be chosen any more. */
const known = (options: { value: string }[], value: unknown) => options.find((o) => o.value === value)?.value ?? '';

function Form({ account, onSent }: { account: Account; onSent: () => Promise<void> }) {
  const theme = useTheme();
  const old = account.sellerInfo;
  const [form, setForm] = useState<Record<string, string>>({
    companyName: textOf(old?.companyName), companyRegistrationNumber: textOf(old?.companyRegistrationNumber), companyType: known(COMPANY_TYPES, old?.companyType),
    registrationDate: textOf(old?.registrationDate).slice(0, 10), taxId: textOf(old?.taxId), sellerType: known(SELLER_TYPES, old?.sellerType), website: textOf(old?.website), businessDescription: textOf(old?.businessDescription),
    contactPerson: textOf(old?.contactPerson) || account.name, phone: textOf(old?.phone) || (account.phone ?? ''), alternatePhone: textOf(old?.alternatePhone),
    address: old?.businessAddress?.address ?? '', city: old?.businessAddress?.city ?? '', state: old?.businessAddress?.state ?? '', postalCode: old?.businessAddress?.postalCode ?? '', country: old?.businessAddress?.country || 'Nepal',
    bankName: old?.bankDetails?.bankName ?? '', accountNumber: old?.bankDetails?.accountNumber ?? '', accountHolderName: old?.bankDetails?.accountHolderName ?? '', branchCode: old?.bankDetails?.branchCode ?? '',
  });
  const [files, setFiles] = useState<Record<string, LocalFile[]>>({});
  const [agree, setAgree] = useState(false);
  const [step, setStep] = useState(0);
  const { busy, error, submit } = useSubmit(PARTNERS);
  const set = (name: string) => (text: string) => setForm((f) => ({ ...f, [name]: text }));
  const field = (name: string) => ({ value: form[name], onChangeText: set(name) });
  const date = form.registrationDate.trim();
  // Typed, not picked: most companies are older than anyone wants to page back in a calendar.
  const goodDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && !!parseIsoDate(date) && date <= today();

  const last = step === STEPS.length - 1;
  const missing = last
    ? [...DOCUMENTS.filter((d) => d.required && !files[d.name]?.length).map((d) => d.label.replace(/^[BT]/, (c) => c.toLowerCase())), ...(agree ? [] : ['agreement'])]
    : Object.entries(NEEDED[step]).filter(([name]) => !form[name].trim() || (name === 'registrationDate' && !goodDate)).map(([, label]) => label);

  const send = async () => {
    const done = await submit(async () => {
      const data = new FormData();
      for (const [key, value] of Object.entries(form)) data.append(key, value.trim());
      for (const [name, list] of Object.entries(files)) for (const file of list) await appendFile(data, name, file);
      await applyAsSeller(data);
    });
    if (done) await onSent();
  };

  return (
    <Screen
      // A new screen per step starts at the top.
      key={step}
      footer={(
        <>
          {error && <Notice tone="bad">{error}</Notice>}
          {missing.length > 0 && <Text kind="small" color="muted" center>Still needed: {missing.join(', ')}</Text>}
          <View style={{ flexDirection: 'row', gap: space.s }}>
            {step > 0 && <Button kind="soft" title="Back" disabled={busy} onPress={() => setStep(step - 1)} />}
            <Button grow title={last ? 'Send application' : 'Next'} busy={busy} disabled={missing.length > 0} onPress={() => (last ? void send() : setStep(step + 1))} />
          </View>
        </>
      )}
    >
      {account.sellerStatus === 'rejected' && step === 0 && (
        <Notice tone="bad">{`Your last application was not approved${old?.rejectionReason ? `: ${old.rejectionReason}` : '.'}\nCorrect it and send it in again.`}</Notice>
      )}
      <View style={{ gap: space.s }}>
        <Text kind="label" color="muted">Step {step + 1} of {STEPS.length}</Text>
        <View style={{ flexDirection: 'row', gap: space.xs }}>
          {STEPS.map((s, i) => <View key={s} style={{ flex: 1, height: 5, borderRadius: radius.full, backgroundColor: i <= step ? theme.primary : theme.line }} />)}
        </View>
        <Text kind="title">{STEPS[step]}</Text>
      </View>

      {step === 0 && (
        <>
          <Text color="muted">Write it as it is on your registration papers.</Text>
          <Field label="Company name" {...field('companyName')} />
          <Field label="Registration number" {...field('companyRegistrationNumber')} />
          <Select label="Company type" options={COMPANY_TYPES} value={form.companyType} onChange={set('companyType')} />
          <Field label="Registration date" {...field('registrationDate')} placeholder="2012-04-30" keyboardType="numbers-and-punctuation" hint="Year-month-day" error={date.length >= 10 && !goodDate ? 'Not a day in the past. Write it like 2012-04-30.' : null} />
          <Field label="Tax number (PAN or VAT)" {...field('taxId')} />
          <Select label="What do you do?" options={SELLER_TYPES} value={form.sellerType} onChange={set('sellerType')} />
          <Field label="Website (optional)" {...field('website')} keyboardType="url" autoCapitalize="none" autoCorrect={false} placeholder="https://" />
          <Field multiline label="About your business" {...field('businessDescription')} placeholder="What tours do you run, where, and for whom?" />
        </>
      )}
      {step === 1 && (
        <>
          <Field label="Contact person" {...field('contactPerson')} />
          <Field label="Phone" {...field('phone')} keyboardType="phone-pad" />
          <Field label="Another phone (optional)" {...field('alternatePhone')} keyboardType="phone-pad" />
          <Field label="Street" {...field('address')} />
          <Field label="City" {...field('city')} />
          <Field label="Province (optional)" {...field('state')} />
          <Field label="Postal code (optional)" {...field('postalCode')} />
          <Field label="Country" {...field('country')} />
          <SectionTitle title="Bank account" />
          <Text color="muted">We send what you earn to this account.</Text>
          <Field label="Bank" {...field('bankName')} />
          <Field label="Account number" {...field('accountNumber')} autoCorrect={false} />
          <Field label="Account holder" {...field('accountHolderName')} />
          <Field label="Branch code (optional)" {...field('branchCode')} />
        </>
      )}
      {last && (
        <>
          <Text color="muted">JPG, PNG or PDF, up to 10 MB each. Only our review team can see these.</Text>
          {DOCUMENTS.map((d) => <PaperField key={d.name} label={d.label} hint={d.hint} required={d.required} max={5} files={files[d.name] ?? []} onChange={(list) => setFiles((f) => ({ ...f, [d.name]: list }))} />)}
          <Toggle label="Everything here is correct" text="I also agree to the seller terms." value={agree} onChange={setAgree} />
        </>
      )}
    </Screen>
  );
}
