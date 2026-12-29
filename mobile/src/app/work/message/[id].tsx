import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type Href, router, Stack, useLocalSearchParams } from 'expo-router';
import { Archive, BadgeCheck, Ellipsis, Info, Map as MapIcon, Send, Trash2, UserCheck, UserPlus } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';
import { getMessages, markRead, sendMessage } from '@/api';
import * as Api from '@/api/work/messages';
import { ListRow } from '@/components/ListRow';
import { QueryView } from '@/components/QueryView';
import { Sheet } from '@/components/Sheet';
import { Text } from '@/components/Text';
import { Card, Footer, MAX_WIDTH, Notice, Pill, styles } from '@/components/ui';
import { type Action, ActionSheet, Lines, StatusPill, useAct, workScreen } from '@/components/work';
import { chatKind, chatName, isGroup, sameDay } from '@/features/chat/logic';
import { PeoplePicker } from '@/features/chat/PeoplePicker';
import { ContactLinks } from '@/features/users/ContactLinks';
import { roleName } from '@/features/users/logic';
import { Avatar } from '@/features/users/PersonRow';
import { moment, plural } from '@/lib/format';
import { useSession } from '@/store/session';
import { radius, space, TOUCH, useTheme } from '@/theme';

const KEY = ['me', 'work', 'messages'];

function PersonCard({ p }: { p: Api.ChatPerson }) {
  const theme = useTheme();
  return (
    <View>
      <View style={[styles.row, { gap: space.m }]}>
        <Avatar name={p.name} image={p.avatar} size={52} />
        <View style={{ flex: 1, gap: 2 }}>
          <View style={styles.row}><Text kind="strong" style={{ flexShrink: 1 }}>{p.name}</Text>{p.verified && <BadgeCheck accessibilityLabel="Email verified" size={18} color={theme.good} />}</View>
          <Pill tone="calm" label={roleName(p.role)} />
        </View>
      </View>
      <ContactLinks email={p.email} phones={p.phone ? [p.phone] : []} website={p.website} />
      <View style={{ paddingTop: space.m }}>
        <Lines rows={[['Phone', p.phone ? null : 'Not provided'], ['Company', p.company], ['Listings', p.businesses?.map((b) => b.name).join(', ')], ['Location', p.location], ['Member since', p.memberSince ? moment(p.memberSince).split(',')[0] : null]]} />
      </View>
    </View>
  );
}

function Details({ c, open, onClose }: { c: Api.WorkConversation; open: boolean; onClose: () => void }) {
  const query = useQuery({ queryKey: [...KEY, 'people', c.id], queryFn: () => Api.getPeople(c.id), enabled: open });
  const assigned = typeof c.assignedTo === 'object' ? c.assignedTo?.name : undefined;
  return (
    <Sheet open={open} onClose={onClose} title="About this conversation">
      <Card><Lines rows={[['Subject', c.subject], ['Kind', chatKind(c)], ['Status', <StatusPill key="s" status={c.status} />], ['Answered by', assigned], ['Started', moment(c.createdAt)]]} /></Card>
      <QueryView query={query}>
        {(who) => (
          <>
            {who.isBroadcast && <Text>Sent to {plural(who.recipientCount, 'person', 'people')}.</Text>}
            {who.guest && (
              <View>
                <Text kind="strong">{who.guest.name || 'Guest'}</Text>
                <Text kind="small" color="muted">Visitor without an account. Your answers go to them by email.</Text>
                <ContactLinks email={who.guest.email} />
              </View>
            )}
            {who.people.map((p) => <PersonCard key={p.id} p={p} />)}
            {!!who.others?.length && <Text kind="heading">Also in this conversation</Text>}
            {who.others?.map((p) => <PersonCard key={p.id} p={p} />)}
          </>
        )}
      </QueryView>
    </Sheet>
  );
}

function Thread() {
  const theme = useTheme();
  const client = useQueryClient();
  const act = useAct(KEY);
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useSession();
  const [text, setText] = useState('');
  const [menu, setMenu] = useState(false);
  const [info, setInfo] = useState(false);
  const [adding, setAdding] = useState<'people' | 'assign' | null>(null);
  const [busy, setBusy] = useState(false);
  const one = useQuery({ queryKey: [...KEY, 'one', id], queryFn: () => Api.getWorkConversation(id) });
  // Only the list knows who the conversation is with.
  const list = useQuery({ queryKey: [...KEY, 'list'], queryFn: Api.getAllConversations });
  const messages = useQuery({ queryKey: [...KEY, 'thread', id], queryFn: () => getMessages(id), refetchInterval: 8_000 });
  const count = messages.data?.length;

  useEffect(() => {
    if (!count) return;
    markRead(id).then(() => Promise.all([[...KEY, 'list'], ['me', 'conversations']].map((queryKey) => client.invalidateQueries({ queryKey }))), () => {});
  }, [id, count, client]);

  const send = useMutation({
    mutationFn: (content: string) => sendMessage(id, content),
    onSuccess: async () => {
      setText('');
      await messages.refetch();
      // An answer changes the status.
      await one.refetch();
    },
  });

  const listed = list.data?.find((x) => x.id === id);
  const c = one.data && { ...listed, ...one.data };
  const admin = user?.roles === 'admin';
  const name = c ? chatName(c, user?.id) : '';
  const guest = c && !c.fromUserId && (c.guestName || c.guestEmail);
  const readOnly = !!c?.isBroadcast && !c.allowParticipantReplies && !admin && c.fromUserId?.id !== user?.id;
  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/work/message' as Href);
  };
  const actions: Action[] = !c ? [] : [
    { title: 'People and details', icon: Info, onPress: () => setInfo(true) },
    ...(c.type === 'enquiry' && c.tourId ? [{ title: 'Open the tour', icon: MapIcon, onPress: () => router.push(`/tour/${c.tourId!.id}`) }] : []),
    ...(admin && !c.isBroadcast ? [
      { title: 'Add people', icon: UserPlus, onPress: () => setAdding('people') },
      { title: 'Choose who answers', icon: UserCheck, onPress: () => setAdding('assign') },
    ] : []),
    ...(c.isArchived ? [] : [{ title: 'Archive', icon: Archive, onPress: () => void act(() => Api.archiveConversation(id)).then((ok) => ok && leave()) }]),
    ...(admin ? [{ title: 'Delete', icon: Trash2, danger: true, onPress: () => void act(() => Api.deleteConversation(id), { title: `Delete the conversation with ${name}?`, text: "It disappears for everyone in it. This can't be undone.", action: 'Delete' }).then((ok) => ok && leave()) }] : []),
  ];

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: theme.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <Stack.Screen
        options={{
          title: name,
          headerRight: () => (
            <Pressable accessibilityRole="button" accessibilityLabel="More" onPress={() => setMenu(true)} style={{ width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' }}>
              <Ellipsis size={24} color={theme.ink} />
            </Pressable>
          ),
        }}
      />
      {c && (
        <View style={{ paddingHorizontal: space.l, backgroundColor: theme.surface, borderBottomWidth: 1, borderColor: theme.line }}>
          <ListRow plain title={c.subject} text={chatKind(c)} end={c.isBroadcast ? undefined : <StatusPill status={c.status} />} onPress={() => setInfo(true)} />
        </View>
      )}
      <QueryView query={messages}>
        {(all) => (
          <FlatList
            inverted
            style={{ flex: 1 }}
            data={[...all].reverse()}
            keyExtractor={(m, i) => m.id ?? `${m.createdAt}-${all.length - i}`}
            contentContainerStyle={{ padding: space.l, gap: space.m, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' }}
            renderItem={({ item, index }) => {
              const mine = item.senderId?.id === user?.id;
              const before = all[all.length - 2 - index];
              const [date, time] = moment(item.createdAt).split(', ');
              return (
                <View>
                  {!sameDay(before?.createdAt, item.createdAt) && <Text center kind="small" color="muted" style={{ paddingBottom: space.m }}>{sameDay(item.createdAt, new Date().toISOString()) ? 'Today' : date}</Text>}
                  <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '84%', gap: 2 }}>
                    {!mine && <Text kind="small" color="muted">{item.senderId?.name ?? c?.guestName ?? 'Guest'}</Text>}
                    <View style={{ backgroundColor: mine ? theme.primary : theme.surface, borderRadius: radius.m, paddingHorizontal: space.m, paddingVertical: space.s, borderWidth: mine ? 0 : 1, borderColor: theme.line }}>
                      <Text selectable style={{ color: mine ? theme.onPrimary : theme.ink }}>{item.content}</Text>
                    </View>
                    <Text kind="small" color="muted" style={{ textAlign: mine ? 'right' : 'left', fontSize: 12 }}>{time}</Text>
                  </View>
                </View>
              );
            }}
          />
        )}
      </QueryView>
      {messages.data && c && (
        <Footer>
          {send.isError && <Notice tone="bad">{send.error.message}</Notice>}
          {readOnly ? <Text color="muted">Answers are turned off for this announcement.</Text> : (
            <>
              {guest && <Text kind="small" color="muted">Your answer goes to {c.guestEmail ?? c.guestName} by email.</Text>}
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
            </>
          )}
        </Footer>
      )}
      <ActionSheet open={menu} onClose={() => setMenu(false)} title={name || 'Conversation'} actions={actions} />
      {c && <Details c={c} open={info} onClose={() => setInfo(false)} />}
      <PeoplePicker
        open={!!adding}
        many={adding === 'people'}
        title={adding === 'assign' ? 'Who answers this?' : 'Add people'}
        action="Add"
        busy={busy}
        onClose={() => setAdding(null)}
        onPick={async (people) => {
          setBusy(true);
          const ok = await act(() => (adding === 'assign' ? Api.assignTo(id, people[0].id) : Api.addPeople(id, people.map((p) => p.id))));
          setBusy(false);
          if (ok) setAdding(null);
        }}
      >
        <Text kind="small" color="muted" style={{ paddingBottom: space.s }}>{c && isGroup(c) ? 'They can read everything written so far.' : 'They join the conversation and can read everything written so far.'}</Text>
      </PeoplePicker>
    </KeyboardAvoidingView>
  );
}

export default workScreen('/work/message', '', Thread);
