import { useQuery } from '@tanstack/react-query';
import { type Href, router } from 'expo-router';
import { LayoutDashboard } from 'lucide-react-native';
import { View } from 'react-native';
import { getMyBusinesses, getSummary } from '@/api/work/common';
import { ListRow } from '@/components/ListRow';
import { PrayerFlags } from '@/components/PrayerFlags';
import { SignInFirst } from '@/components/SignInFirst';
import { Text } from '@/components/Text';
import { Loading, Screen, SectionTitle } from '@/components/ui';
import { WorkHome } from '@/features/home/WorkHome';
import { isStaff, workMenu } from '@/lib/access';
import { useSession } from '@/store/session';

/** Where admins, tour operators and partner businesses start. */
export default function Dashboard() {
  const { user, ready } = useSession();
  const staff = isStaff(user?.roles);
  const businesses = useQuery({ queryKey: ['me', 'businesses'], queryFn: getMyBusinesses, enabled: staff });
  const summary = useQuery({ queryKey: ['me', 'work', 'summary'], queryFn: getSummary, enabled: staff });
  if (!ready) return <Loading />;
  if (!user || !staff) return <Screen top><SignInFirst icon={LayoutDashboard} title="Your business" text="Sign in with your business account." /></Screen>;
  return (
    <Screen top onRefresh={() => Promise.all([businesses.refetch(), summary.refetch()])}>
      <PrayerFlags count={10} height={30} />
      <View>
        <Text color="muted">Welcome back</Text>
        <Text kind="title">{user.name}</Text>
      </View>
      <WorkHome query={summary} />
      {workMenu(user.roles, businesses.data).map((section) => (
        <View key={section.title}>
          <SectionTitle title={section.title} />
          {section.items.map((item) => <ListRow key={item.path + item.title} icon={item.icon} title={item.title} onPress={() => router.push(item.path as Href)} />)}
        </View>
      ))}
    </Screen>
  );
}
