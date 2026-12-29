import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Send } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';
import * as Api from '@/api';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Footer, MAX_WIDTH, Notice, styles } from '@/components/ui';
import { ago } from '@/lib/format';
import { useSession } from '@/store/session';
import { radius, space, TOUCH, useTheme } from '@/theme';
import { conversationTitle } from '../messages';

export default function ConversationScreen() {
  const theme = useTheme();
  const client = useQueryClient();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useSession();
  const [text, setText] = useState('');
  const conversation = useQuery({ queryKey: ['me', 'conversation', id], queryFn: () => Api.getConversation(id), enabled: !!user });
  const messages = useQuery({ queryKey: ['me', 'conversation', id, 'messages'], queryFn: () => Api.getMessages(id), enabled: !!user, refetchInterval: 8_000 });
  const count = messages.data?.length;

  useEffect(() => {
    if (!count) return;
    Api.markRead(id).then(() => client.invalidateQueries({ queryKey: ['me', 'conversations'] }), () => {});
  }, [id, count, client]);

  const send = useMutation({
    mutationFn: (content: string) => Api.sendMessage(id, content),
    onSuccess: () => {
      setText('');
      return messages.refetch();
    },
  });

  const c = conversation.data;
  const readOnly = !!c?.isBroadcast && !c.allowParticipantReplies;
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: theme.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <Stack.Screen options={{ title: c ? conversationTitle(c) : '' }} />
      <QueryView query={messages}>
        {(list) => (
          <FlatList
            inverted
            style={{ flex: 1 }}
            data={[...list].reverse()}
            keyExtractor={(m, i) => m.id ?? `${m.createdAt}-${list.length - i}`}
            contentContainerStyle={{ padding: space.l, gap: space.m, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' }}
            renderItem={({ item }) => {
              const mine = item.senderId ? item.senderId.id === user?.id : item.role === 'customer';
              return (
                <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '84%', gap: 2 }}>
                  {!mine && !!item.senderId?.name && <Text kind="small" color="muted">{item.senderId.name}</Text>}
                  <View style={{ backgroundColor: mine ? theme.primary : theme.surface, borderRadius: radius.m, paddingHorizontal: space.m, paddingVertical: space.s, borderWidth: mine ? 0 : 1, borderColor: theme.line }}>
                    <Text selectable style={{ color: mine ? theme.onPrimary : theme.ink }}>{item.content}</Text>
                  </View>
                  <Text kind="small" color="muted" style={{ textAlign: mine ? 'right' : 'left', fontSize: 12 }}>{ago(item.createdAt)}</Text>
                </View>
              );
            }}
          />
        )}
      </QueryView>
      {messages.data && (
        <Footer>
          {send.isError && <Notice tone="bad">{send.error.message}</Notice>}
          {readOnly ? <Text color="muted">Only the sender can write in this conversation.</Text> : (
            <View style={[styles.row, { alignItems: 'flex-end' }]}>
              <TextInput
                accessibilityLabel="Your message"
                placeholder="Write a message"
                placeholderTextColor={theme.muted}
                value={text}
                onChangeText={setText}
                multiline
                maxLength={5000}
                style={[styles.input, { flex: 1, maxHeight: 130, color: theme.ink, borderColor: theme.line, backgroundColor: theme.bg }]}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Send"
                disabled={!text.trim() || send.isPending}
                onPress={() => send.mutate(text.trim())}
                style={{ width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.primary, opacity: text.trim() ? 1 : 0.4 }}
              >
                {send.isPending ? <ActivityIndicator color={theme.onPrimary} /> : <Send size={20} color={theme.onPrimary} />}
              </Pressable>
            </View>
          )}
        </Footer>
      )}
    </KeyboardAvoidingView>
  );
}
