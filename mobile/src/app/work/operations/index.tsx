import { UserRole } from '@tourbnt/shared';
import { router, Stack } from 'expo-router';
import { CalendarRange } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Filters } from '@/components/form';
import { workScreen } from '@/components/work';
import { AttentionBoard } from '@/features/operations/AttentionBoard';
import { Overview, Requests, Suppliers, Trips } from '@/features/operations/Overview';
import { useSession } from '@/store/session';
import { space, TOUCH, useTheme } from '@/theme';

const TABS = [
  { value: 'attention', label: 'Needs attention' },
  { value: 'overview', label: 'Overview' },
  { value: 'requests', label: 'Supplier requests' },
  { value: 'trips', label: 'Upcoming trips' },
  { value: 'suppliers', label: 'Suppliers' },
] as const;

function Operations() {
  const theme = useTheme();
  const admin = useSession().user?.roles === UserRole.ADMIN;
  const [tab, setTab] = useState<(typeof TABS)[number]['value']>('attention');
  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          title: admin ? 'Operations' : 'Needs attention',
          headerRight: () => (
            <Pressable accessibilityRole="button" accessibilityLabel="Tour timeline" onPress={() => router.push('/work/operations/timeline')} style={{ width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' }}>
              <CalendarRange size={24} color={theme.primary} />
            </Pressable>
          ),
        }}
      />
      {admin && (
        <View style={{ paddingHorizontal: space.l, paddingVertical: space.s, borderBottomWidth: 1, borderColor: theme.line }}>
          <Filters options={[...TABS]} value={tab} onChange={setTab} />
        </View>
      )}
      {tab === 'attention' ? <AttentionBoard />
        : tab === 'overview' ? <Overview onOpen={setTab} />
        : tab === 'requests' ? <Requests />
        : tab === 'trips' ? <Trips />
        : <Suppliers />}
    </View>
  );
}

export default workScreen('/work/operations', 'Operations', Operations);
