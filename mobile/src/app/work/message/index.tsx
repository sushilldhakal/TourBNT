import { useQuery } from '@tanstack/react-query';
import { type Href, Redirect, router, useLocalSearchParams } from 'expo-router';
import { ListFilter, MessageSquare } from 'lucide-react-native';
import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { getAllConversations } from '@/api/work/messages';
import { Filters, SearchField } from '@/components/form';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Chip, Empty, MAX_WIDTH, styles } from '@/components/ui';
import { ActionSheet, HeaderAdd, StatusPill, workScreen } from '@/components/work';
import { type Box, BOXES, chatKind, chatName, inBox } from '@/features/chat/logic';
import { PersonRow } from '@/features/users/PersonRow';
import { ago, plural } from '@/lib/format';
import { useSession } from '@/store/session';
import { radius, space, useTheme } from '@/theme';

const STATUSES = [
  { value: '', label: 'Any status' },
  { value: 'open', label: 'Open' },
  { value: 'replied', label: 'Replied' },
  { value: 'closed', label: 'Closed' },
];

function Inbox() {
  const theme = useTheme();
  const { user } = useSession();
  const [box, setBox] = useState<Box>('all');
  const [status, setStatus] = useState('');
  const [choosing, setChoosing] = useState(false);
  const [text, setText] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const admin = user?.roles === 'admin';
  const query = useQuery({ queryKey: ['me', 'work', 'messages', 'list'], queryFn: getAllConversations, refetchInterval: 15_000 });
  const start = () => router.push('/work/message/new' as Href);
  return (
    <>
      {admin && <HeaderAdd label="New message" onPress={start} />}
      <QueryView query={query}>
        {(list) => {
          const needle = text.trim().toLowerCase();
          const shown = list.filter((c) => inBox(c, box) && (!status || c.status === status) && `${chatName(c, user?.id)} ${c.subject} ${c.guestEmail ?? ''} ${c.tourId?.title ?? ''}`.toLowerCase().includes(needle));
          const unread = list.filter((c) => inBox(c, 'unread')).length;
          return (
            <FlatList
              style={{ flex: 1, backgroundColor: theme.bg }}
              contentContainerStyle={{ width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', padding: space.l, paddingBottom: space.xxl }}
              data={shown}
              keyExtractor={(c) => c.id}
              keyboardShouldPersistTaps="handled"
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await query.refetch();
                setRefreshing(false);
              }}
              ListHeaderComponent={
                <View style={{ gap: space.m }}>
                  <SearchField value={text} onChange={setText} placeholder="Search name, subject or tour" />
                  <Filters value={box} onChange={setBox} options={BOXES.filter((b) => ['all', 'unread', 'archive', box].includes(b.value) || list.some((c) => inBox(c, b.value))).map((b) => (b.value === 'unread' && unread ? { ...b, label: `Unread ${unread}` } : b))} />
                  <View style={styles.row}>
                    <Text kind="small" color="muted" style={{ flex: 1 }}>{plural(shown.length, 'conversation')}</Text>
                    <Chip icon={ListFilter} on={!!status} label={STATUSES.find((s) => s.value === status)!.label} onPress={() => setChoosing(true)} />
                  </View>
                </View>
              }
              ListEmptyComponent={
                list.length
                  ? <Empty icon={MessageSquare} title={box === 'unread' && !needle ? 'You have read everything' : 'Nothing here'} text={box === 'archive' ? 'Conversations you archive wait here. A new message brings them back.' : needle || status ? 'Try another word or status.' : undefined} />
                  : <Empty icon={MessageSquare} title="No messages yet" text={admin ? 'Questions from the website arrive here.' : 'Questions about your business and news from TourBNT arrive here.'} action={admin ? 'New message' : undefined} onAction={start} />
              }
              renderItem={({ item: c }) => {
                const name = chatName(c, user?.id);
                const isNew = !!c.unreadCount;
                return (
                  <PersonRow
                    name={name}
                    text={[c.lastMessageFromMe ? 'You:' : '', (c.lastMessage ?? c.subject).replace(/\s+/g, ' ')].join(' ').trim()}
                    lines={isNew ? 2 : 1}
                    onPress={() => router.push(`/work/message/${c.id}` as Href)}
                    end={
                      <View style={{ alignItems: 'flex-end', gap: space.xs }}>
                        <Text kind="small" color={isNew ? 'primary' : 'muted'}>{ago(c.lastMessageAt ?? c.createdAt)}</Text>
                        {isNew ? (
                          <View accessibilityLabel={`${c.unreadCount} unread`} style={{ minWidth: 24, height: 24, borderRadius: radius.full, paddingHorizontal: 6, backgroundColor: theme.primary, alignItems: 'center', justifyContent: 'center' }}>
                            <Text kind="label" style={{ color: theme.onPrimary }}>{c.unreadCount}</Text>
                          </View>
                        ) : c.status === 'open' && !c.isBroadcast ? null : <StatusPill status={c.isBroadcast ? null : c.status} />}
                      </View>
                    }
                  >
                    <Text kind="small" color="muted" numberOfLines={1}>{chatKind(c)}</Text>
                  </PersonRow>
                );
              }}
            />
          );
        }}
      </QueryView>
      <ActionSheet open={choosing} onClose={() => setChoosing(false)} title="Show" actions={STATUSES.map((s) => ({ title: s.label, onPress: () => setStatus(s.value) }))} />
    </>
  );
}

function Messages() {
  // Links in mails and notifications name one conversation this way.
  const { conversationId } = useLocalSearchParams<{ conversationId?: string }>();
  return conversationId ? <Redirect href={`/work/message/${conversationId}` as Href} /> : <Inbox />;
}

export default workScreen('/work/message', 'Messages', Messages);
