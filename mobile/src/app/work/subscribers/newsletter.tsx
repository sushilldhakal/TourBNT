import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { getNewsletters, type Newsletter, sendNewsletter } from '@/api/work/subscribers';
import { ListRow } from '@/components/ListRow';
import { QueryView } from '@/components/QueryView';
import { Sheet } from '@/components/Sheet';
import { Text } from '@/components/Text';
import { Button, Field, Notice, Screen, SectionTitle } from '@/components/ui';
import { Lines, StatusPill, workScreen } from '@/components/work';
import { confirm } from '@/lib/dialog';
import { isEmail, moment, plural } from '@/lib/format';
import { useSession } from '@/store/session';

const KEY = ['me', 'work', 'subscribers', 'newsletters'];
const reached = (n: Newsletter) => (n.status === 'sending' ? `Sending, ${n.sentCount} of ${n.recipientCount} so far` : `${n.sentCount} of ${n.recipientCount} sent${n.failedCount ? `, ${n.failedCount} failed` : ''}`);

function Newsletters() {
  const client = useQueryClient();
  const { user } = useSession();
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [test, setTest] = useState(user?.email ?? '');
  const [checked, setChecked] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const query = useQuery({ queryKey: KEY, queryFn: getNewsletters, refetchInterval: ({ state }) => (state.data?.items.some((n) => n.status === 'sending') ? 5000 : false) });
  const open = query.data?.items.find((n) => n.id === openId);
  const readers = query.data?.activeSubscribers;
  const errors = {
    subject: subject.trim().length < 3 ? 'Write a subject of at least 3 letters.' : subject.trim().length > 150 ? 'Keep the subject under 150 letters.' : null,
    body: body.trim().length < 10 ? 'Write a few words more.' : null,
  };
  const send = useMutation({
    mutationFn: (testEmail?: string) => sendNewsletter({ subject: subject.trim(), body: body.trim(), ...(testEmail ? { testEmail } : {}) }),
    onSuccess: (_, testEmail) => {
      if (testEmail) return;
      setSubject('');
      setBody('');
      setChecked(false);
      return client.invalidateQueries({ queryKey: KEY });
    },
  });
  const ready = () => {
    setChecked(true);
    return !errors.subject && !errors.body;
  };
  const change = (set: (t: string) => void) => (t: string) => {
    set(t);
    send.reset();
  };
  return (
    <Screen
      onRefresh={() => query.refetch()}
      footer={
        <>
          {send.isError && <Notice tone="bad">{send.error.message}</Notice>}
          {send.isSuccess && <Notice tone="good">{send.variables ? `A test copy is on its way to ${send.variables}.` : 'Your newsletter is being sent. The list below shows how far it is.'}</Notice>}
          <Button
            title={readers === undefined ? 'Send' : `Send to ${plural(readers, 'subscriber')}`}
            disabled={!readers}
            busy={send.isPending && !send.variables}
            onPress={async () => {
              if (ready() && await confirm(`Send to ${plural(readers ?? 0, 'subscriber')}?`, `"${subject.trim()}" goes to everyone who is subscribed. It can't be stopped once it starts.`, 'Send')) send.mutate(undefined);
            }}
          />
        </>
      }
    >
      <Field label="Subject" value={subject} onChangeText={change(setSubject)} error={checked ? errors.subject : null} maxLength={150} />
      <Field label="Message" value={body} onChangeText={change(setBody)} error={checked ? errors.body : null} multiline hint="Plain text. An empty line starts a new paragraph. Every mail ends with a link to unsubscribe." />
      <SectionTitle title="Try it first" />
      <Field label="Send a test copy to" value={test} onChangeText={setTest} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} error={test && !isEmail(test) ? 'Enter an email address, like name@example.com.' : null} />
      <Button kind="soft" title="Send a test copy" disabled={!isEmail(test)} busy={send.isPending && !!send.variables} onPress={() => ready() && send.mutate(test.trim())} />

      <View>
        <SectionTitle title="Sent before" />
        <Text kind="small" color="muted">The last 50. Test copies are not listed.</Text>
        <QueryView query={query}>
          {({ items }) => items.length
            ? items.map((n) => <ListRow key={n.id} title={n.subject} text={`${moment(n.sentAt ?? n.createdAt)}\n${reached(n)}`} end={<StatusPill status={n.status} />} onPress={() => setOpenId(n.id)} />)
            : <Text color="muted">You haven&apos;t sent a newsletter yet.</Text>}
        </QueryView>
      </View>
      <Sheet open={!!open} onClose={() => setOpenId(null)} title={open?.subject ?? ''} footer={<Button kind="soft" title="Use this text again" onPress={() => { if (open) { setSubject(open.subject); setBody(open.body); send.reset(); } setOpenId(null); }} />}>
        {open && (
          <>
            <Lines rows={[['Status', <StatusPill key="s" status={open.status} />], ['Sent', moment(open.sentAt ?? open.createdAt)], ['Reached', reached(open)]]} />
            <Text selectable>{open.body}</Text>
          </>
        )}
      </Sheet>
    </Screen>
  );
}

export default workScreen('/work/subscribers', 'Newsletter', Newsletters);
