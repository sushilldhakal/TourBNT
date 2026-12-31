import { useMutation, useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Camera, FileText, Fingerprint, KeyRound, Pencil, PenLine, Trash2, UserRound } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, View } from 'react-native';
import * as Api from '@/api/work/profile';
import { ListRow } from '@/components/ListRow';
import { QueryView } from '@/components/QueryView';
import { Sheet } from '@/components/Sheet';
import { Text } from '@/components/Text';
import { Button, Card, Field, Notice, Pill, Screen, SectionTitle } from '@/components/ui';
import { Lines, More, StatusPill, useAct, workScreen } from '@/components/work';
import { tell } from '@/lib/dialog';
import { ago, day, words } from '@/lib/format';
import { safeLink } from '@/lib/richText';
import { pickPhotos } from '@/lib/upload';
import { useSession } from '@/store/session';
import { space, useTheme } from '@/theme';

const KEY = ['me', 'work', 'profile'];

function Avatar({ user }: { user: Api.FullProfile }) {
  const theme = useTheme();
  const { refresh } = useSession();
  const act = useAct(KEY);
  const [busy, setBusy] = useState(false);
  const change = async () => {
    const [file] = await pickPhotos().catch(() => []);
    if (!file) return;
    setBusy(true);
    await act(async () => {
      await Api.setAvatar(file);
      await refresh();
    });
    setBusy(false);
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.l }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Change your photo" onPress={() => void change()} disabled={busy}>
        <View style={{ width: 84, height: 84, borderRadius: 42, overflow: 'hidden', backgroundColor: theme.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
          {busy ? <ActivityIndicator color={theme.primary} /> : user.avatar ? <Image source={user.avatar} contentFit="cover" style={{ width: 84, height: 84 }} /> : <UserRound size={36} color={theme.primary} />}
        </View>
        <View style={{ position: 'absolute', right: -2, bottom: -2, width: 32, height: 32, borderRadius: 16, backgroundColor: theme.primary, alignItems: 'center', justifyContent: 'center' }}>
          <Camera size={16} color={theme.onPrimary} />
        </View>
      </Pressable>
      <View style={{ flex: 1, gap: 2 }}>
        <Text kind="title">{user.name}</Text>
        <Text kind="small" color="muted">{user.email}</Text>
        <Pill tone="calm" label={user.roles === 'seller' ? 'Tour operator' : words(user.roles)} />
      </View>
    </View>
  );
}

function BankForm({ bank }: { bank: Api.Bank }) {
  const act = useAct(KEY);
  const [form, setForm] = useState<Api.Bank>(bank);
  const [busy, setBusy] = useState(false);
  const field = (key: keyof Api.Bank, label: string, numeric?: boolean) => (
    <Field label={label} value={form[key] ?? ''} onChangeText={(text) => setForm({ ...form, [key]: text })} autoCorrect={false} keyboardType={numeric ? 'numbers-and-punctuation' : undefined} />
  );
  const save = async () => {
    setBusy(true);
    const done = await act(() => Api.saveBank(Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v?.trim()]))));
    setBusy(false);
    if (done) tell('Bank details saved');
  };
  return (
    <>
      <SectionTitle title="Bank details" />
      <Text kind="small" color="muted">Your payouts go to this account.</Text>
      {field('bankName', 'Bank')}
      {field('accountHolderName', 'Account holder')}
      {field('accountNumber', 'Account number', true)}
      {field('branchCode', 'Branch code')}
      <Button title="Save bank details" busy={busy} disabled={JSON.stringify(form) === JSON.stringify(bank) || !Object.values(form).some((v) => v?.trim())} onPress={() => void save()} />
    </>
  );
}

const DOCUMENTS: Record<string, string> = {
  businessRegistration: 'Business registration', taxRegistration: 'Tax registration', idVerification: 'Owner ID', businessLicense: 'Tourism licence',
  bankStatement: 'Bank statement', businessInsurance: 'Business insurance',
};

function CompanyInfo({ c }: { c: Api.Company }) {
  const a = c.businessAddress;
  // Newer applications keep the files by kind, older ones as one list.
  const files = (Array.isArray(c.documents) ? c.documents.map((f) => [f.type ?? '', f] as const) : Object.entries(c.documents ?? {}).flatMap(([kind, list]) => (list ?? []).map((f) => [kind, f] as const)))
    .map(([kind, f]) => ({ name: DOCUMENTS[kind] ?? (words(kind) || 'Document'), file: f.original_filename, url: safeLink(f.secure_url ?? f.url) }));
  return (
    <>
      <SectionTitle title="Company" />
      <StatusPill status={c.rejectionReason ? 'rejected' : c.isApproved ? 'approved' : 'pending'} />
      {!!c.rejectionReason && <Notice tone="bad">Reason: {c.rejectionReason}</Notice>}
      <Card>
        <Lines rows={[
          ['Company', c.companyName], ['Kind of operator', words(c.sellerType)], ['Legal form', words(c.companyType)], ['Registration number', c.companyRegistrationNumber],
          ['Registered', day(c.registrationDate)], ['Tax ID', c.taxId], ['Website', c.website], ['Contact person', c.contactPerson], ['Phone', c.phone], ['Other phone', c.alternatePhone],
          ['Address', a ? [a.address, [a.city, a.state, a.postalCode].filter(Boolean).join(', '), a.country].filter(Boolean).join('\n') : ''], ['Applied', day(c.appliedAt)],
        ]} />
        {!!c.businessDescription && <Text kind="small">{c.businessDescription}</Text>}
      </Card>
      {files.map((f, i) => f.url && <ListRow key={i} icon={FileText} title={f.name} text={f.file} onPress={() => void Linking.openURL(f.url!)} />)}
      <Text kind="small" color="muted">These come from your application. Write to TourBnT to change them.</Text>
    </>
  );
}

function Passkeys() {
  const act = useAct([...KEY, 'passkeys']);
  const query = useQuery({ queryKey: [...KEY, 'passkeys'], queryFn: Api.getPasskeys });
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const rename = useMutation({
    mutationFn: () => Api.renamePasskey(editing!.id, editing!.name.trim()),
    onSuccess: () => {
      setEditing(null);
      void query.refetch();
    },
  });
  if (!query.data?.length) return null;
  return (
    <View>
      <Text kind="label" color="muted">Passkeys for the website</Text>
      {query.data.map((k) => {
        const name = k.name || 'Passkey';
        return (
          <ListRow
            key={k.id}
            icon={Fingerprint}
            title={name}
            text={k.lastUsedAt ? `Used ${ago(k.lastUsedAt)}` : `Added ${ago(k.createdAt)}, not used yet`}
            onPress={() => setEditing({ id: k.id, name })}
            action={<More title={name} actions={[
              { title: 'Rename', icon: Pencil, onPress: () => setEditing({ id: k.id, name }) },
              { title: 'Remove', icon: Trash2, danger: true, onPress: () => void act(() => Api.removePasskey(k.id), { title: `Remove ${name}?`, text: 'You can no longer sign in to the website with it.', action: 'Remove' }) },
            ]} />}
          />
        );
      })}
      <Sheet open={!!editing} onClose={() => setEditing(null)} title="Rename passkey" footer={<Button title="Save" busy={rename.isPending} disabled={!editing?.name.trim()} onPress={() => rename.mutate()} />}>
        <Field label="Name" value={editing?.name ?? ''} onChangeText={(name) => setEditing((e) => e && { ...e, name })} maxLength={60} />
        {rename.isError && <Notice tone="bad">{rename.error.message}</Notice>}
      </Sheet>
    </View>
  );
}

function Profile() {
  const query = useQuery({ queryKey: KEY, queryFn: Api.getProfile });
  return (
    <Screen onRefresh={() => query.refetch()}>
      <QueryView query={query}>
        {(user) => (
          <>
            <Avatar user={user} />
            <View>
              <ListRow icon={PenLine} title="Name, email and phone" text={user.phone || undefined} onPress={() => router.push('/edit-profile')} />
              <ListRow icon={KeyRound} title="Change password" onPress={() => router.push('/change-password')} />
            </View>
            <Passkeys />
            {user.roles === 'seller' && <BankForm key={JSON.stringify(user.sellerInfo?.bankDetails)} bank={user.sellerInfo?.bankDetails ?? {}} />}
            {!!user.sellerInfo?.companyName && <CompanyInfo c={user.sellerInfo} />}
          </>
        )}
      </QueryView>
    </Screen>
  );
}

export default workScreen('/work/profile', 'My profile', Profile);
