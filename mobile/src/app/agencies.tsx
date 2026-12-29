import { router } from 'expo-router';
import { Building2 } from 'lucide-react-native';
import * as Api from '@/api';
import { ListRow } from '@/components/ListRow';
import { PagedList } from '@/components/PagedList';
import { Empty } from '@/components/ui';
import { plural } from '@/lib/format';

export default function Agencies() {
  return (
    <PagedList
      queryKey={['agencies']}
      gap={0}
      load={Api.getAgencies}
      render={(a) => <ListRow icon={Building2} title={a.name} text={[a.location, plural(a.tourCount, 'tour')].filter(Boolean).join(', ')} onPress={() => router.push(`/agency/${a.id}`)} />}
      empty={<Empty icon={Building2} title="No operators yet" />}
    />
  );
}
