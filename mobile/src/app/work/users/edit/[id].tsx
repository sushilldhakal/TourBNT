import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { Eye, EyeOff, Images, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { deleteUser, getUser, updateUser, type UserRow } from '@/api/work/users';
import { PhotoField, Select } from '@/components/form';
import { ListRow } from '@/components/ListRow';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Button, Card, Field, Notice, Pill, Screen, SectionTitle, styles } from '@/components/ui';
import { Lines, StatusPill, useAct, workScreen } from '@/components/work';
import { GalleryPicker } from '@/features/gallery';
import { DocumentLinks } from '@/features/users/ContactLinks';
import { fromSeller, roleName, ROLES } from '@/features/users/logic';
import { Avatar } from '@/features/users/PersonRow';
import { confirm, tell } from '@/lib/dialog';
import { isEmail, moment } from '@/lib/format';
import { useSession } from '@/store/session';
import { space } from '@/theme';

const KEY = ['me', 'work', 'users'];
const BANK: [string, string][] = [['bankName', 'Bank name'], ['accountHolderName', 'Account holder'], ['accountNumber', 'Account number'], ['branchCode', 'Branch code']];

function start(u: UserRow): Record<string, string> {
  const bank = u.sellerInfo?.bankDetails ?? {};
  return {
    name: u.name ?? '', email: u.email ?? '', phone: u.phone ?? '', roles: u.role, avatarUrl: u.avatar ?? '',
    bankName: bank.bankName ?? '', accountHolderName: bank.accountHolderName ?? '', accountNumber: bank.accountNumber ?? '', branchCode: bank.branchCode ?? '',
  };
}

function Form({ user }: { user: UserRow }) {
  const client = useQueryClient();
  const act = useAct(KEY);
  const { user: me, refresh } = useSession();
  const [was, setWas] = useState(() => start(user));
  const [form, setForm] = useState(was);
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [picking, setPicking] = useState(false);
  const [checked, setChecked] = useState(false);
  const set = (key: string) => (value: string) => setForm((f) => ({ ...f, [key]: value }));

  const next = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim()]));
  const errors = {
    name: next.name.length < 2 ? 'Enter at least 2 letters.' : null,
    email: !isEmail(next.email) ? 'Enter an email address, like name@example.com.' : null,
    // The API keeps the old value when these are empty, so say so instead of pretending.
    phone: was.phone && !next.phone ? 'The number can be changed but not removed.' : null,
    bank: BANK.some(([k]) => was[k]) && !BANK.some(([k]) => next[k]) ? 'Keep at least one bank detail. They can be changed but not all removed.' : null,
    password: password && password.length < 8 ? 'Use at least 8 characters.' : null,
  };
  const bad = Object.values(errors).some(Boolean);
  const changes = Object.fromEntries(Object.entries(next).filter(([k, v]) => v !== was[k]));
  if (BANK.some(([k]) => k in changes)) for (const [k] of BANK) changes[k] = next[k];
  if (password) changes.password = password;
  const changed = Object.keys(changes).length > 0;

  const save = useMutation({
    mutationFn: async () => updateUser(user.id, changes),
    onSuccess: async () => {
      setWas(next);
      setForm(next);
      setPassword('');
      setChecked(false);
      if (user.id === me?.id) await refresh();
      await Promise.all([KEY, ['work-user', user.id]].map((queryKey) => client.invalidateQueries({ queryKey })));
    },
  });
  const submit = async () => {
    setChecked(true);
    if (bad) return;
    if (changes.roles) {
      const own = user.id === me?.id;
      const ok = await confirm(
        `Change the role to ${roleName(changes.roles)}?`,
        own ? 'This is your own account. You lose the admin pages at once and only another admin can give them back.' : changes.roles === 'admin' ? `${form.name} will be able to change everything on TourBNT, other accounts included.` : `${form.name} gets the pages of a ${roleName(changes.roles).toLowerCase()} account and loses those of a ${roleName(was.roles).toLowerCase()} account.`,
        'Change role',
      );
      if (!ok) return;
    }
    save.mutate();
  };
  const remove = async () => {
    if (await act(() => deleteUser(user.id), { title: `Delete ${user.name}?`, text: `The account ${user.email} is removed for good. Accounts with bookings, stories or other records can't be deleted.`, action: 'Delete account' })) {
      if (router.canGoBack()) router.back();
      else router.replace('/work/users' as Href);
      tell('Account deleted', user.email);
    }
  };

  const company = user.sellerInfo ? fromSeller(user) : null;
  return (
    <Screen
      footer={
        <>
          {checked && bad && <Notice tone="bad">{errors.bank ?? 'Check the fields marked in red.'}</Notice>}
          {save.isError && <Notice tone="bad">{/already exists/i.test(save.error.message) ? 'Another account already uses this email address.' : save.error.message}</Notice>}
          {save.isSuccess && !changed && <Notice tone="good">Saved.</Notice>}
          <Button title="Save changes" disabled={!changed} busy={save.isPending} onPress={() => void submit()} />
        </>
      }
    >
      <View style={[styles.row, { gap: space.l }]}>
        <Avatar size={72} name={user.name} image={form.avatarUrl} />
        <View style={{ flex: 1, gap: space.xs }}>
          <Text kind="heading">{user.name}</Text>
          <Text kind="small" color="muted" selectable>{user.email}</Text>
          <View style={[styles.row, { flexWrap: 'wrap' }]}>
            <Pill tone={user.role === 'admin' ? 'warn' : 'calm'} label={roleName(user.role)} />
            <Pill tone={user.verified ? 'good' : 'warn'} label={user.verified ? 'Email verified' : 'Email not verified'} />
          </View>
        </View>
      </View>
      <Text kind="small" color="muted">Joined {moment(user.createdAt)}</Text>

      <SectionTitle title="Details" />
      <Field label="Full name" value={form.name} onChangeText={set('name')} error={checked ? errors.name : null} autoCapitalize="words" />
      <Field label="Phone" value={form.phone} onChangeText={set('phone')} error={checked ? errors.phone : null} keyboardType="phone-pad" />
      <Field label="Email" value={form.email} onChangeText={set('email')} error={checked ? errors.email : null} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
      <Select label="Role" value={form.roles} onChange={set('roles')} options={ROLES.map((r) => ({ value: r.value, label: r.one }))} hint="The role decides which pages this person can open." />
      <PhotoField label="Photo" value={null} onChange={(url) => set('avatarUrl')(url ?? '')} hint="Shown after you save.">
        <Button kind="plain" icon={Images} title="From gallery" onPress={() => setPicking(true)} />
        {!!form.avatarUrl && <Button kind="plain" title="Remove photo" onPress={() => set('avatarUrl')('')} />}
      </PhotoField>

      <SectionTitle title="Bank account" />
      {BANK.map(([key, label]) => <Field key={key} label={label} value={form[key]} onChangeText={set(key)} autoCorrect={false} />)}

      {company && (
        <>
          <SectionTitle title="Company" />
          <Card>
            <Lines rows={[['Name', user.sellerInfo?.companyName], ...company.facts, ['Address', company.address], ['Website', company.website], ['Application', user.sellerInfo?.companyName ? <StatusPill key="s" status={company.status} /> : null]]} />
          </Card>
          <Text kind="small" color="muted">The company name can&apos;t be changed after registration.</Text>
          {!!user.sellerInfo?.companyName && <ListRow title="Open the application" text="Documents, decision and reasons" onPress={() => router.push(`/work/users/application/${user.id}?kind=seller` as Href)} />}
          {!user.sellerInfo?.companyName && <DocumentLinks files={company.documents} />}
        </>
      )}

      <SectionTitle title="New password" />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry={!shown} error={checked ? errors.password : null} hint="Leave empty to keep the current one. At least 8 characters." autoCapitalize="none" autoComplete="new-password" autoCorrect={false} />
      <Button kind="plain" icon={shown ? EyeOff : Eye} title={shown ? 'Hide password' : 'Show password'} onPress={() => setShown(!shown)} />

      {user.id !== me?.id && (
        <>
          <SectionTitle title="Delete" />
          <Button kind="danger" icon={Trash2} title="Delete this account" onPress={() => void remove()} />
        </>
      )}
      <GalleryPicker open={picking} onClose={() => setPicking(false)} onPick={([url]) => set('avatarUrl')(url)} />
    </Screen>
  );
}

function EditUser() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // Not under 'me': a form must never start from an old copy saved on the phone.
  const query = useQuery({ queryKey: ['work-user', id], queryFn: () => getUser(id), gcTime: 0 });
  return <QueryView query={query}>{(user) => <Form key={user.id} user={user} />}</QueryView>;
}

export default workScreen('/work/users', 'Account', EditUser);
