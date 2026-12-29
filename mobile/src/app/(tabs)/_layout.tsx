import { Tabs } from 'expo-router/js-tabs';
import { Compass, Heart, House, LayoutDashboard, Luggage, UserRound } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isStaff } from '@/lib/access';
import { useSession } from '@/store/session';
import { font, useTheme } from '@/theme';

export default function TabsLayout() {
  const theme = useTheme();
  const { bottom } = useSafeAreaInsets();
  // Businesses get their dashboard; a traveller's own two tabs make room for it.
  const staff = isStaff(useSession().user?.roles);
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.primary,
        tabBarInactiveTintColor: theme.muted,
        // Mukta is a tall font: its labels don't fit the default 49.
        tabBarStyle: { backgroundColor: theme.surface, borderTopColor: theme.line, height: 58 + bottom },
        tabBarLabelStyle: { fontFamily: font.medium, fontSize: 12, lineHeight: 18 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: ({ color, size }) => <House color={color} size={size} /> }} />
      <Tabs.Screen name="explore" options={{ title: 'Explore', tabBarIcon: ({ color, size }) => <Compass color={color} size={size} /> }} />
      <Tabs.Screen name="dashboard" options={{ href: staff ? undefined : null, title: 'Dashboard', tabBarIcon: ({ color, size }) => <LayoutDashboard color={color} size={size} /> }} />
      <Tabs.Screen name="saved" options={{ href: staff ? null : undefined, title: 'Saved', tabBarIcon: ({ color, size }) => <Heart color={color} size={size} /> }} />
      <Tabs.Screen name="trips" options={{ href: staff ? null : undefined, title: 'Trips', tabBarIcon: ({ color, size }) => <Luggage color={color} size={size} /> }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: ({ color, size }) => <UserRound color={color} size={size} /> }} />
    </Tabs>
  );
}
