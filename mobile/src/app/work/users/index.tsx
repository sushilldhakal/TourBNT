import { useQuery } from '@tanstack/react-query';
import { type Href, router } from 'expo-router';
import { ArrowDownUp, BadgeCheck, ClipboardCheck, Users as People } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { getApplicationCounts, getRoleCounts, getUsers } from '@/api/work/users';
import { Filters, SearchField, useSettled } from '@/components/form';
import { ListRow } from '@/components/ListRow';
import { PagedList } from '@/components/PagedList';
import { Text } from '@/components/Text';
import { Chip, Empty, Pill, styles } from '@/components/ui';
import { ActionSheet, workScreen } from '@/components/work';
import { roleName, ROLES, userTitle } from '@/features/users/logic';
import { PersonRow } from '@/features/users/PersonRow';
import { count, moment, plural } from '@/lib/format';
import { space, useTheme } from '@/theme';

const SORTS = [
  { label: 'Newest first', sort: 'createdAt', order: 'desc' },
  { label: 'Oldest first', sort: 'createdAt', order: 'asc' },
  { label: 'Name A to Z', sort: 'name', order: 'asc' },
  { label: 'Email A to Z', sort: 'email', order: 'asc' },
];

function Users() {
  const theme = useTheme();
  const [role, setRole] = useState('');
  const [text, setText] = useState('');
  const [sort, setSort] = useState(SORTS[0]);
  const [sorting, setSorting] = useState(false);
  const q = useSettled(text.trim());
  const counts = useQuery({ queryKey: ['me', 'work', 'users', 'counts'], queryFn: getRoleCounts });
  const applications = useQuery({ queryKey: ['me', 'work', 'users', 'applications', 'counts'], queryFn: getApplicationCounts });
  const waiting = Object.values(applications.data ?? {}).reduce((sum, c) => sum + (c.pending ?? 0), 0);
  const tabs = [
    { value: '', label: counts.data ? `All ${count(counts.data.total)}` : 'All' },
    ...ROLES.filter((r) => r.value !== 'subscriber' || counts.data?.counts.subscriber).map((r) => ({ value: r.value, label: counts.data ? `${r.many} ${count(counts.data.counts[r.value] ?? 0)}` : r.many })),
  ];
  return (
    <>
      <PagedList
        gap={0}
        queryKey={['me', 'work', 'users', 'list', role, q, sort.label]}
        load={(page, signal) => getUsers(page, { roles: role, q, sort: sort.sort, order: sort.order }, signal)}
        header={(total) => (
          <View style={{ gap: space.m }}>
            {waiting > 0 && <ListRow icon={ClipboardCheck} title={`${plural(waiting, 'application')} to check`} onPress={() => router.push('/work/users/seller-applications' as Href)} />}
            <SearchField value={text} onChange={setText} placeholder="Name, business, email or phone" />
            <Filters options={tabs} value={role} onChange={setRole} />
            <View style={styles.row}>
              <Text kind="small" color="muted" style={{ flex: 1 }}>{total === undefined ? '' : plural(total, 'account')}</Text>
              <Chip icon={ArrowDownUp} label={sort.label} onPress={() => setSorting(true)} />
            </View>
          </View>
        )}
        empty={<Empty icon={People} title="No accounts found" text={q ? 'Try another word or another role.' : 'Nobody has this role yet.'} />}
        render={(u) => {
          const title = userTitle(u);
          return (
            <PersonRow
              name={title}
              image={u.avatar}
              text={[title !== u.name && u.name, u.email, u.phone].filter(Boolean).join('\n')}
              lines={3}
              onPress={() => router.push(`/work/users/edit/${u.id}` as Href)}
            >
              <View style={[styles.row, { flexWrap: 'wrap', marginTop: 2 }]}>
                <Pill tone={u.role === 'admin' ? 'warn' : 'calm'} label={roleName(u.role)} />
                {u.verified
                  ? <View style={[styles.row, { gap: space.xs }]}><BadgeCheck size={16} color={theme.good} /><Text kind="small" color="good">Email verified</Text></View>
                  : <Text kind="small" color="warn">Email not verified</Text>}
                <Text kind="small" color="muted">Joined {moment(u.createdAt).split(',')[0]}</Text>
              </View>
            </PersonRow>
          );
        }}
      />
      <ActionSheet open={sorting} onClose={() => setSorting(false)} title="Sort by" actions={SORTS.map((s) => ({ title: s.label, onPress: () => setSort(s) }))} />
    </>
  );
}

export default workScreen('/work/users', 'Users', Users);
