import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import * as Api from '@/api';
import { HumanCheck, type HumanCheckHandle, humanCheckOn } from '@/components/HumanCheck';
import { PrayerFlags } from '@/components/PrayerFlags';
import { Text } from '@/components/Text';
import { Button, Field, Notice, Screen } from '@/components/ui';
import { isEmail } from '@/lib/format';
import { useSession } from '@/store/session';

/** A question about a tour goes to its operator; anything else goes to TourBNT. */
export default function Contact() {
  const params = useLocalSearchParams<{ tourId?: string; tourTitle?: string; reference?: string; subject?: string; message?: string }>();
  const client = useQueryClient();
  const { user } = useSession();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState(params.reference ? `Booking ${params.reference}` : (params.tourTitle ?? params.subject ?? ''));
  const [message, setMessage] = useState(params.message ?? '');
  const [token, setToken] = useState<string | null>(null);
  const check = useRef<HumanCheckHandle>(null);
  const needsCheck = humanCheckOn && !user;

  const send = useMutation({
    mutationFn: () => Api.startConversation(
      {
        type: params.tourId ? 'enquiry' : 'contact',
        tourId: params.tourId,
        subject: subject.trim(),
        message: message.trim(),
        ...(user ? {} : { guestName: name.trim(), guestEmail: email.trim() }),
      },
      token,
    ),
    onSuccess: () => client.invalidateQueries({ queryKey: ['me', 'conversations'] }),
    onError: () => check.current?.reset(),
  });

  if (send.isSuccess) {
    return (
      <Screen>
        <PrayerFlags count={5} height={64} />
        <Text kind="title">Message sent</Text>
        <Text>{user ? 'The answer comes to your messages in the app.' : `The answer goes to ${email.trim()}.`}</Text>
        {user ? <Button title="Open messages" onPress={() => router.replace('/messages')} /> : <Button title="Done" onPress={() => router.back()} />}
      </Screen>
    );
  }

  const ready = !!subject.trim() && !!message.trim() && (user || (!!name.trim() && isEmail(email))) && (!needsCheck || token);
  return (
    <Screen>
      <Text>{params.tourId ? `Your message goes to the operator of ${params.tourTitle ?? 'this tour'}.` : 'Your message goes to the TourBNT team.'}</Text>
      {!user && (
        <>
          <Field label="Your name" value={name} onChangeText={setName} autoComplete="name" />
          <Field label="Your email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" />
        </>
      )}
      <Field label="Subject" value={subject} onChangeText={setSubject} maxLength={200} />
      <Field label="Message" value={message} onChangeText={setMessage} multiline maxLength={5000} />
      {needsCheck && <HumanCheck ref={check} onToken={setToken} />}
      {send.isError && <Notice tone="bad">{send.error.message}</Notice>}
      <Button title="Send message" disabled={!ready} busy={send.isPending} onPress={() => send.mutate()} />
    </Screen>
  );
}
