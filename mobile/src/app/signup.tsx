import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useRef, useState } from 'react';
import * as Api from '@/api';
import { HumanCheck, type HumanCheckHandle, humanCheckOn } from '@/components/HumanCheck';
import { PrayerFlags } from '@/components/PrayerFlags';
import { Text } from '@/components/Text';
import { Button, Field, Notice, Screen } from '@/components/ui';
import { SITE_URL } from '@/lib/config';
import { isEmail } from '@/lib/format';

export default function Signup() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const check = useRef<HumanCheckHandle>(null);
  const register = useMutation({
    mutationFn: () => Api.register({ name: name.trim(), email: email.trim(), phone: phone.trim(), password }, token),
    onError: () => check.current?.reset(),
  });
  if (register.isSuccess) {
    // The API adds the new user only when no email went out; its message then says what to do.
    const emailSent = !register.data.data;
    return (
      <Screen>
        <PrayerFlags count={5} height={64} />
        <Text kind="title">{emailSent ? 'Check your email' : 'Your account is created'}</Text>
        <Text>{emailSent ? `We sent a link to ${email.trim()}. Open it, then sign in here.` : register.data.message}</Text>
        <Button title="Sign in" onPress={() => router.replace('/login')} />
      </Screen>
    );
  }
  const shortPassword = password.length > 0 && password.length < 8;
  const ready = name.trim().length > 1 && isEmail(email) && phone.replace(/\D/g, '').length >= 7 && password.length >= 8 && (!humanCheckOn || token);
  return (
    <Screen>
      <Field label="Full name" value={name} onChangeText={setName} autoComplete="name" textContentType="name" />
      <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" />
      <Field label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" hint="At least 8 characters" error={shortPassword ? 'Use at least 8 characters' : null} />
      <HumanCheck ref={check} onToken={setToken} />
      {register.isError && <Notice tone="bad">{register.error.message}</Notice>}
      <Button title="Create account" busy={register.isPending} disabled={!ready} onPress={() => register.mutate()} />
      <Text kind="small" color="muted" center>
        By creating an account you agree to the{' '}
        <Text kind="small" color="primary" accessibilityRole="link" onPress={() => void WebBrowser.openBrowserAsync(`${SITE_URL}/terms`)}>terms</Text> and{' '}
        <Text kind="small" color="primary" accessibilityRole="link" onPress={() => void WebBrowser.openBrowserAsync(`${SITE_URL}/privacy`)}>privacy policy</Text>.
      </Text>
      <Button kind="plain" title="I already have an account" onPress={() => router.replace('/login')} />
    </Screen>
  );
}
