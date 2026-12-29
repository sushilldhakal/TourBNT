import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { UserRound } from 'lucide-react-native';
import { useState } from 'react';
import * as Api from '@/api';
import type { SessionUser } from '@/api/types';
import { SignInFirst } from '@/components/SignInFirst';
import { Button, Field, Notice, Screen } from '@/components/ui';
import { isEmail } from '@/lib/format';
import { useSession } from '@/store/session';

function Form({ user }: { user: SessionUser }) {
  const { refresh } = useSession();
  const client = useQueryClient();
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [phone, setPhone] = useState(user.phone ?? '');
  const save = useMutation({
    mutationFn: async () => {
      await Api.updateMe({ name: name.trim(), email: email.trim(), phone: phone.trim() });
      await refresh();
      void client.invalidateQueries({ queryKey: ['me', 'work', 'profile'] });
    },
    onSuccess: () => router.back(),
  });
  return (
    <Screen>
      <Field label="Full name" value={name} onChangeText={setName} autoComplete="name" />
      <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" hint="You sign in with this email." />
      <Field label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" />
      {save.isError && <Notice tone="bad">{save.error.message}</Notice>}
      <Button title="Save" busy={save.isPending} disabled={name.trim().length < 2 || !isEmail(email)} onPress={() => save.mutate()} />
    </Screen>
  );
}

export default function EditProfile() {
  const { user } = useSession();
  return user ? <Form user={user} /> : <Screen><SignInFirst icon={UserRound} title="Your details" text="Sign in to change them." /></Screen>;
}
