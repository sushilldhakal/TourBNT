import { useQuery } from '@tanstack/react-query';
import { type Href, router } from 'expo-router';
import { ClipboardCheck } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import type { ApplicationStatus } from '@/api/work/common';
import { getApplicationCounts, getBusinessApplications, getSellerApplications } from '@/api/work/users';
import { Filters, SearchField, useSettled } from '@/components/form';
import { PagedList } from '@/components/PagedList';
import { Text } from '@/components/Text';
import { Empty } from '@/components/ui';
import { workScreen } from '@/components/work';
import { type Application, APPLICATION_KINDS, fromBusiness, fromSeller } from '@/features/users/logic';
import { PersonRow } from '@/features/users/PersonRow';
import type { BusinessType } from '@/lib/access';
import { ago, words } from '@/lib/format';
import { space } from '@/theme';

function Applications() {
  const [kind, setKind] = useState('seller');
  const [status, setStatus] = useState<ApplicationStatus>('pending');
  const [text, setText] = useState('');
  const q = useSettled(text.trim());
  const counts = useQuery({ queryKey: ['me', 'work', 'users', 'applications', 'counts'], queryFn: getApplicationCounts });
  const here = counts.data?.[kind];
  return (
    <PagedList<Application>
      gap={0}
      queryKey={['me', 'work', 'users', 'applications', kind, status, q]}
      load={async (page, signal) => {
        if (kind === 'seller') {
          const found = await getSellerApplications(status, q, page, signal);
          return { ...found, items: found.items.map(fromSeller) };
        }
        const found = await getBusinessApplications(kind as BusinessType, status, q, page, signal);
        return { ...found, items: found.items.map(fromBusiness) };
      }}
      header={() => (
        <View style={{ gap: space.m, paddingBottom: space.s }}>
          <Filters value={kind} onChange={setKind} options={APPLICATION_KINDS.map((k) => ({ ...k, label: counts.data?.[k.value]?.pending ? `${k.label} (${counts.data[k.value].pending} new)` : k.label }))} />
          <SearchField value={text} onChange={setText} placeholder="Search by name" />
          <Filters value={status} onChange={setStatus} options={(['pending', 'approved', 'rejected'] as const).map((s) => ({ value: s, label: here ? `${words(s)} ${here[s] ?? 0}` : words(s) }))} />
        </View>
      )}
      empty={<Empty icon={ClipboardCheck} title={status === 'pending' && !q ? 'Nothing to check' : 'No applications found'} text={status === 'pending' && !q ? 'New applications appear here.' : 'Try another name, status or kind.'} />}
      render={(a) => (
        <PersonRow
          name={a.title}
          image={a.picture}
          text={[a.subtitle, a.email].filter(Boolean).join('\n')}
          lines={2}
          end={<Text kind="small" color="muted">{ago(a.submittedAt)}</Text>}
          onPress={() => router.push(`/work/users/application/${a.id}?kind=${a.kind}` as Href)}
        />
      )}
    />
  );
}

export default workScreen('/work/users/seller-applications', 'Applications', Applications);
