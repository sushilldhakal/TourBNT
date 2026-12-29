import { useQuery } from '@tanstack/react-query';
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { Trash2, UserRound } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { approveApplication, deleteApplication, getBusiness, getUser, rejectApplication } from '@/api/work/users';
import { ListRow } from '@/components/ListRow';
import { QueryView } from '@/components/QueryView';
import { Sheet } from '@/components/Sheet';
import { Text } from '@/components/Text';
import { Button, Card, Field, Notice, Screen, SectionTitle, styles } from '@/components/ui';
import { Lines, StatusPill, useAct, workScreen } from '@/components/work';
import { ContactLinks, DocumentLinks } from '@/features/users/ContactLinks';
import { type Application, fromBusiness, fromSeller } from '@/features/users/logic';
import { Avatar } from '@/features/users/PersonRow';
import { ApiError } from '@/api/client';
import { moment } from '@/lib/format';
import { space } from '@/theme';

const KEY = ['me', 'work', 'users'];

function Detail({ a, reload }: { a: Application; reload: () => Promise<unknown> }) {
  const act = useAct(KEY);
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const run = async (name: string, work: () => Promise<unknown>, ask?: { title: string; text: string; action: string }) => {
    setBusy(name);
    const done = await act(work, ask);
    setBusy(null);
    return done;
  };
  const remove = async () => {
    const seller = a.kind === 'seller';
    const done = await run('delete', () => deleteApplication(a.kind, a.id), {
      title: `Delete ${a.title}?`,
      text: seller ? 'The application, company and bank details are removed. The account stays as a customer account.' : 'The listing goes, with its documents, reviews and ads. The account stays.',
      action: 'Delete',
    });
    if (!done) return;
    if (router.canGoBack()) router.back();
    else router.replace('/work/users/seller-applications' as Href);
  };
  return (
    <Screen
      onRefresh={reload}
      footer={
        <View style={styles.row}>
          {a.status !== 'rejected' && <Button grow kind="danger" title="Reject" onPress={() => setRejecting(true)} />}
          {a.status !== 'approved' && <Button grow title="Approve" busy={busy === 'approve'} onPress={() => void run('approve', () => approveApplication(a.kind, a.id))} />}
        </View>
      }
    >
      <View style={[styles.row, { gap: space.l }]}>
        <Avatar size={64} name={a.title} image={a.picture} />
        <View style={{ flex: 1, gap: space.xs }}>
          <Text kind="heading">{a.title}</Text>
          <Text kind="small" color="muted">{a.subtitle}</Text>
          <StatusPill status={a.status} />
        </View>
      </View>
      {a.status === 'rejected' && !!a.rejectionReason && <Notice tone="bad">Rejected: {a.rejectionReason}</Notice>}
      {!!a.holdReason && <Notice tone="warn">On hold: {a.holdReason}</Notice>}
      {!!a.description && <Text>{a.description}</Text>}
      <Card>
        <Lines rows={[...a.facts, ['Address', a.address], ['Applied', moment(a.submittedAt)], ['Approved', a.status === 'approved' ? moment(a.approvedAt) : null]]} />
      </Card>
      {a.bank.length > 0 && <Card><Text kind="strong">Bank account</Text><Lines rows={a.bank} /></Card>}
      <View>
        <SectionTitle title="Documents" />
        {a.documents.length ? <DocumentLinks files={a.documents} /> : <Text color="muted">No documents were sent.</Text>}
      </View>
      <View>
        <SectionTitle title="Contact" />
        <ContactLinks email={a.email} phones={a.phones} website={a.website} />
        <ListRow icon={UserRound} title="Open the account" text="Role, password and details" onPress={() => router.push(`/work/users/edit/${a.userId}` as Href)} />
      </View>
      <Button kind="danger" icon={Trash2} title={a.kind === 'seller' ? 'Delete application' : 'Delete listing'} busy={busy === 'delete'} onPress={() => void remove()} />

      <Sheet
        open={rejecting}
        onClose={() => setRejecting(false)}
        title={`Reject ${a.title}?`}
        footer={
          <Button
            kind="danger"
            title="Reject application"
            disabled={!reason.trim()}
            busy={busy === 'reject'}
            onPress={async () => {
              if (await run('reject', () => rejectApplication(a.kind, a.id, reason.trim()))) {
                setRejecting(false);
                setReason('');
              }
            }}
          />
        }
      >
        <Field label="Reason" value={reason} onChangeText={setReason} multiline autoFocus hint={a.status === 'approved' ? 'The applicant is told this reason and loses the business pages.' : 'The applicant is told this reason.'} />
      </Sheet>
    </Screen>
  );
}

function ApplicationScreen() {
  const { id, kind = 'seller' } = useLocalSearchParams<{ id: string; kind?: string }>();
  const query = useQuery({
    queryKey: [...KEY, 'application', kind, id],
    queryFn: async () => {
      if (kind !== 'seller') return fromBusiness(await getBusiness(id));
      const user = await getUser(id);
      if (!user.sellerInfo) throw new ApiError('This application was deleted.', 404);
      return fromSeller(user);
    },
  });
  return <QueryView query={query}>{(a) => <Detail a={a} reload={() => query.refetch()} />}</QueryView>;
}

export default workScreen('/work/users/seller-applications', 'Application', ApplicationScreen);
