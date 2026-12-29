import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type Href, router } from 'expo-router';
import { Lock, UserPlus } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { type Audience, startBroadcast, startDirect, startGroup } from '@/api/work/messages';
import { Filters, Select, Toggle } from '@/components/form';
import { Text } from '@/components/Text';
import { Button, Empty, Field, Notice, Screen } from '@/components/ui';
import { workScreen } from '@/components/work';
import { AUDIENCES } from '@/features/chat/logic';
import { PeoplePicker, type Pick } from '@/features/chat/PeoplePicker';
import { confirm } from '@/lib/dialog';
import { useSession } from '@/store/session';
import { space } from '@/theme';

type Kind = 'direct' | 'group' | 'broadcast';

function NewMessage() {
  const client = useQueryClient();
  const { user } = useSession();
  const [kind, setKind] = useState<Kind>('direct');
  const [people, setPeople] = useState<Pick[]>([]);
  const [picking, setPicking] = useState(false);
  const [name, setName] = useState('');
  const [audience, setAudience] = useState<Audience>('all');
  const [replies, setReplies] = useState(false);
  const [message, setMessage] = useState('');
  const text = message.trim();
  const send = useMutation({
    mutationFn: () => {
      if (kind === 'direct') return startDirect(people[0].id, text);
      if (kind === 'group') return startGroup({ groupName: name.trim(), participantIds: people.map((p) => p.id), message: text });
      return startBroadcast({ groupName: name.trim() || AUDIENCES.find((a) => a.value === audience)!.name, broadcastAudience: audience, message: text, allowParticipantReplies: replies });
    },
    onSuccess: async (c) => {
      await client.invalidateQueries({ queryKey: ['me', 'work', 'messages'] });
      router.replace(`/work/message/${c.id}` as Href);
    },
  });
  if (user?.roles !== 'admin') return <Screen><Empty icon={Lock} title="Only for admins" text="Admins start conversations. You can answer the ones in your list." /></Screen>;

  const who = { all: 'everyone', users: 'all customers', sellers: 'all businesses' }[audience];
  const ready = !!text && (kind === 'broadcast' || (people.length > 0 && (kind === 'direct' || !!name.trim())));
  return (
    <Screen
      footer={
        <>
          {send.isError && <Notice tone="bad">{send.error.message}</Notice>}
          <Button
            title={kind === 'broadcast' ? 'Send announcement' : 'Send'}
            disabled={!ready}
            busy={send.isPending}
            onPress={async () => {
              if (kind !== 'broadcast' || await confirm('Send this announcement?', `It goes to ${who} at once and can't be taken back.`, 'Send')) send.mutate();
            }}
          />
        </>
      }
    >
      <Filters value={kind} onChange={(k) => { setKind(k); setPeople(k === 'direct' ? people.slice(0, 1) : people); }} options={[{ value: 'direct', label: 'One person' }, { value: 'group', label: 'Group' }, { value: 'broadcast', label: 'Announcement' }]} />
      {kind === 'broadcast' ? (
        <>
          <Select label="To" value={audience} onChange={setAudience} options={AUDIENCES.map((a) => ({ value: a.value as Audience, label: a.label, text: a.text }))} hint={AUDIENCES.find((a) => a.value === audience)!.text} />
          <Field label="Name" value={name} onChangeText={setName} placeholder={AUDIENCES.find((a) => a.value === audience)!.name} hint="People see this in their list." />
          <Toggle label="Allow answers" text="Everyone who gets the announcement also sees the answers." value={replies} onChange={setReplies} />
        </>
      ) : (
        <>
          <View style={{ gap: space.s }}>
            <Text kind="label">To</Text>
            {people.length > 0 && <Text>{people.map((p) => p.name).join(', ')}</Text>}
            <Button kind="soft" icon={UserPlus} title={people.length ? 'Change' : kind === 'direct' ? 'Choose a person' : 'Choose people'} onPress={() => setPicking(true)} />
          </View>
          {kind === 'group' && <Field label="Group name" value={name} onChangeText={setName} />}
        </>
      )}
      <Field label="Message" value={message} onChangeText={setMessage} multiline maxLength={5000} hint={kind === 'direct' ? 'If you two already have a conversation, this continues it.' : undefined} />
      <PeoplePicker open={picking} title={kind === 'direct' ? 'Choose a person' : 'Choose people'} many={kind === 'group'} value={people} onClose={() => setPicking(false)} onPick={(p) => { setPeople(p); setPicking(false); }} />
    </Screen>
  );
}

export default workScreen('/work/message', 'New message', NewMessage);
