import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import * as Api from '@/api';
import { HumanCheck, type HumanCheckHandle, humanCheckOn } from '@/components/HumanCheck';
import { Text } from '@/components/Text';
import { Button, Field, Notice, Screen } from '@/components/ui';
import { isEmail } from '@/lib/format';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const check = useRef<HumanCheckHandle>(null);
  const send = useMutation({ mutationFn: () => Api.forgotPassword(email.trim(), token), onError: () => check.current?.reset() });
  if (send.isSuccess) {
    return (
      <Screen>
        <Text kind="title">Check your email</Text>
        <Text>If {email.trim()} has an account, a link to choose a new password is on its way. The link opens our website; then sign in here.</Text>
        <Button title="Done" onPress={() => router.back()} />
      </Screen>
    );
  }
  return (
    <Screen>
      <Text>Enter your email and we send you a link to choose a new password.</Text>
      <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" />
      <HumanCheck ref={check} onToken={setToken} />
      {send.isError && <Notice tone="bad">{send.error.message}</Notice>}
      <Button title="Send link" busy={send.isPending} disabled={!isEmail(email) || (humanCheckOn && !token)} onPress={() => send.mutate()} />
    </Screen>
  );
}
