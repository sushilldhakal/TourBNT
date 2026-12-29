import { useQuery } from '@tanstack/react-query';
import { type Href, router } from 'expo-router';
import { Ellipsis, Mail, MailPlus, Send, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { addSubscriber, getSubscribers, removeSubscriber, type Subscriber } from '@/api/work/subscribers';
import { Filters, SearchField } from '@/components/form';
import { ListRow } from '@/components/ListRow';
import { QueryView } from '@/components/QueryView';
import { Sheet } from '@/components/Sheet';
import { Text } from '@/components/Text';
import { Button, Empty, Field, MAX_WIDTH, Notice } from '@/components/ui';
import { ActionSheet, HeaderAdd, useAct, workScreen } from '@/components/work';
import { openLink } from '@/features/users/ContactLinks';
import { splitEmails } from '@/features/users/logic';
import { isEmail, moment, plural } from '@/lib/format';
import { space, useTheme } from '@/theme';

const KEY = ['me', 'work', 'subscribers'];
const some = (list: string[]) => (list.length > 5 ? `${list.slice(0, 5).join('\n')}\nand ${list.length - 5} more` : list.join('\n'));

function AddSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const act = useAct(KEY);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(0);
  const [result, setResult] = useState<{ added: number; failed: string[] } | null>(null);
  const { good, bad } = splitEmails(text, isEmail);
  const add = async () => {
    const failed: string[] = [];
    // The API takes one address at a time.
    await act(async () => {
      for (const [i, email] of good.entries()) {
        setBusy(i + 1);
        await addSubscriber(email).catch((e: Error) => failed.push(`${email}: ${e.message}`));
      }
    });
    setBusy(0);
    setResult({ added: good.length - failed.length, failed });
    setText(bad.join('\n'));
  };
  const close = () => {
    if (busy) return;
    setText('');
    setResult(null);
    onClose();
  };
  return (
    <Sheet
      open={open}
      onClose={close}
      title="Add subscribers"
      footer={<Button title={busy ? `Adding ${busy} of ${good.length}` : good.length > 1 ? `Add ${good.length} addresses` : 'Add'} busy={busy > 0} disabled={!good.length} onPress={() => void add()} />}
    >
      <Text color="muted">Only add people who asked for your newsletter.</Text>
      {!!result?.added && <Notice tone="good">{plural(result.added, 'address', 'addresses')} added.</Notice>}
      {!!result?.failed.length && <Notice tone="bad">Not added:{'\n'}{some(result.failed)}</Notice>}
      <Field label="Email addresses" value={text} onChangeText={(t) => { setText(t); setResult(null); }} multiline keyboardType="email-address" autoCapitalize="none" autoCorrect={false} hint="One, or paste a list with commas or new lines between them." />
      {bad.length > 0 && !/[^\s,;]$/.test(text) && <Notice tone="warn">These don&apos;t look like email addresses and stay out:{'\n'}{some(bad)}</Notice>}
    </Sheet>
  );
}

function Subscribers() {
  const theme = useTheme();
  const act = useAct(KEY);
  const [text, setText] = useState('');
  const [show, setShow] = useState<'all' | 'on' | 'off'>('all');
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<Subscriber | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const query = useQuery({ queryKey: [...KEY, 'list'], queryFn: getSubscribers });
  return (
    <>
      <HeaderAdd label="Add subscribers" onPress={() => setAdding(true)} />
      <QueryView query={query}>
        {(list) => {
          const found = list.filter((s) => s.email.toLowerCase().includes(text.trim().toLowerCase()));
          const on = found.filter((s) => !s.unsubscribedAt);
          const shown = show === 'all' ? found : show === 'on' ? on : found.filter((s) => s.unsubscribedAt);
          return (
            <FlatList
              style={{ flex: 1, backgroundColor: theme.bg }}
              contentContainerStyle={{ width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', padding: space.l, paddingBottom: space.xxl }}
              data={shown}
              keyExtractor={(s) => s.id}
              keyboardShouldPersistTaps="handled"
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await query.refetch();
                setRefreshing(false);
              }}
              ListHeaderComponent={
                <View style={{ gap: space.m }}>
                  <Button icon={Send} title="Write a newsletter" onPress={() => router.push('/work/subscribers/newsletter' as Href)} />
                  <SearchField value={text} onChange={setText} placeholder="Search by email" />
                  <Filters value={show} onChange={setShow} options={[{ value: 'all', label: `All ${found.length}` }, { value: 'on', label: `Subscribed ${on.length}` }, { value: 'off', label: `Unsubscribed ${found.length - on.length}` }]} />
                </View>
              }
              ListEmptyComponent={<Empty icon={list.length ? Mail : MailPlus} title={list.length ? 'Nobody found' : 'No subscribers yet'} text={list.length ? 'Try another address.' : 'People sign up at the bottom of the website, or you add them.'} />}
              renderItem={({ item: s }) => (
                <ListRow
                  title={s.email}
                  text={s.unsubscribedAt ? `Unsubscribed ${moment(s.unsubscribedAt).split(',')[0]}` : `Since ${moment(s.subscribedAt ?? s.createdAt).split(',')[0]}`}
                  end={<Ellipsis size={22} color={theme.muted} />}
                  onPress={() => setOpen(s)}
                />
              )}
            />
          );
        }}
      </QueryView>
      <ActionSheet
        open={!!open}
        onClose={() => setOpen(null)}
        title={open?.email ?? ''}
        actions={open ? [
          { title: 'Write an email', icon: Mail, onPress: () => openLink(`mailto:${open.email}`) },
          { title: 'Remove', icon: Trash2, danger: true, onPress: () => void act(() => removeSubscriber(open.email), { title: `Remove ${open.email}?`, text: 'This address gets no more newsletters and leaves the list.', action: 'Remove' }) },
        ] : []}
      />
      <AddSheet open={adding} onClose={() => setAdding(false)} />
    </>
  );
}

export default workScreen('/work/subscribers', 'Subscribers', Subscribers);
