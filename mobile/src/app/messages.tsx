import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { MessageCircle } from 'lucide-react-native';
import { View } from 'react-native';
import * as Api from '@/api';
import type { Conversation } from '@/api/types';
import { ListRow } from '@/components/ListRow';
import { QueryView } from '@/components/QueryView';
import { SignInFirst } from '@/components/SignInFirst';
import { Text } from '@/components/Text';
import { Button, Empty, Screen } from '@/components/ui';
import { ago } from '@/lib/format';
import { useSession } from '@/store/session';
import { space } from '@/theme';

export const conversationTitle = (c: Conversation) => c.groupName || c.tourId?.title || c.subject || 'Conversation';

export default function Messages() {
  const { user } = useSession();
  const query = useQuery({ queryKey: ['me', 'conversations'], queryFn: Api.getConversations, enabled: !!user, refetchInterval: 30_000 });
  if (!user) return <Screen><SignInFirst icon={MessageCircle} title="Your messages" text="Sign in to read answers from tour operators." /></Screen>;
  return (
    <Screen onRefresh={() => query.refetch()}>
      <QueryView query={query}>
        {(list) => list.length === 0
          ? <Empty icon={MessageCircle} title="No messages yet" text="Ask an operator about a tour and the answer lands here." action="Write to TourBnT" onAction={() => router.push('/contact')} />
          : (
            <View>
              {list.map((c) => (
                <ListRow
                  key={c.id}
                  title={conversationTitle(c)}
                  text={[c.lastMessageFromMe && 'You:', c.lastMessage].filter(Boolean).join(' ')}
                  unread={!!c.unreadCount}
                  end={c.unreadCount ? undefined : <Text kind="small" color="muted">{ago(c.lastMessageAt ?? c.createdAt)}</Text>}
                  onPress={() => router.push(`/conversation/${c.id}`)}
                />
              ))}
              <View style={{ marginTop: space.l }}><Button kind="soft" title="New message to TourBnT" onPress={() => router.push('/contact')} /></View>
            </View>
          )}
      </QueryView>
    </Screen>
  );
}
