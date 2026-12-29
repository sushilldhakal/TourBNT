import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type Href, router } from 'expo-router';
import { Bell } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import * as Api from '@/api';
import { QueryView } from '@/components/QueryView';
import { SignInFirst } from '@/components/SignInFirst';
import { Text } from '@/components/Text';
import { Empty, Screen, styles } from '@/components/ui';
import { notificationPage } from '@/lib/access';
import { ago } from '@/lib/format';
import { useSession } from '@/store/session';
import { space, useTheme } from '@/theme';

export default function Notifications() {
  const theme = useTheme();
  const client = useQueryClient();
  const { user } = useSession();
  const query = useQuery({ queryKey: ['me', 'notifications'], queryFn: Api.getNotifications, enabled: !!user });
  const read = useMutation({ mutationFn: Api.readNotification, onSettled: () => client.invalidateQueries({ queryKey: ['me', 'notifications'] }) });
  if (!user) return <Screen><SignInFirst icon={Bell} title="Notifications" text="Sign in to see news about your trips." /></Screen>;
  return (
    <Screen onRefresh={() => query.refetch()}>
      <QueryView query={query}>
        {({ items }) => items.length === 0
          ? <Empty icon={Bell} title="Nothing new" text="News about your bookings and messages shows up here." />
          : items.map((n) => {
            const page = notificationPage(n.type, user.roles);
            return (
            <Pressable
              key={n.id}
              accessibilityRole="button"
              accessibilityHint={page ? 'Opens the page it is about' : n.isRead ? undefined : 'Marks it as read'}
              disabled={n.isRead && !page}
              onPress={() => {
                if (!n.isRead) read.mutate(n.id);
                if (page) router.push(page as Href);
              }}
              style={{ gap: 2, paddingBottom: space.l, borderBottomWidth: 1, borderColor: theme.line }}
            >
              <View style={styles.row}>
                {!n.isRead && <View accessibilityLabel="Unread" style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: theme.primary }} />}
                <Text kind={n.isRead ? 'body' : 'strong'} style={{ flex: 1 }}>{n.title}</Text>
                <Text kind="small" color="muted">{ago(n.createdAt)}</Text>
              </View>
              <Text color="muted">{n.message}</Text>
            </Pressable>
            );
          })}
      </QueryView>
    </Screen>
  );
}
