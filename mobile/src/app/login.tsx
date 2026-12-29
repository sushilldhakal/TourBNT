import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import * as Api from '@/api';
import { HumanCheck, type HumanCheckHandle, humanCheckOn } from '@/components/HumanCheck';
import { PrayerFlags } from '@/components/PrayerFlags';
import { Text } from '@/components/Text';
import { Button, Field, Notice, Screen } from '@/components/ui';
import { isStaff } from '@/lib/access';
import { isEmail } from '@/lib/format';
import { useSession } from '@/store/session';

export default function Login() {
  const { setUser } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const check = useRef<HumanCheckHandle>(null);
  const login = useMutation({
    mutationFn: async () => {
      await Api.login(email.trim(), password, token);
      // The login answer has only the basics; this one also has the phone number for bookings.
      return Api.getMe();
    },
    onSuccess: (user) => {
      setUser(user);
      if (isStaff(user.roles)) router.dismissTo('/dashboard');
      else if (router.canGoBack()) router.back();
      else router.replace('/');
    },
    onError: () => check.current?.reset(),
  });
  const ready = isEmail(email) && !!password && (!humanCheckOn || token);
  const submit = () => {
    if (ready && !login.isPending) login.mutate();
  };
  return (
    <Screen>
      <PrayerFlags count={10} height={32} />
      <Text color="muted">Use the same account as on the TourBNT website.</Text>
      <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="username" />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="current-password" textContentType="password" onSubmitEditing={submit} />
      <HumanCheck ref={check} onToken={setToken} />
      {login.isError && <Notice tone="bad">{login.error.message}</Notice>}
      <Button title="Sign in" busy={login.isPending} disabled={!ready} onPress={submit} />
      <Button kind="plain" title="Forgot your password?" onPress={() => router.push('/forgot-password')} />
      <Button kind="soft" title="Create an account" onPress={() => router.replace('/signup')} />
    </Screen>
  );
}
