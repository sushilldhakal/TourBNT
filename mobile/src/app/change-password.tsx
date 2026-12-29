import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import * as Api from '@/api';
import { Button, Field, Notice, Screen } from '@/components/ui';
import { tell } from '@/lib/dialog';

export default function ChangePassword() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const save = useMutation({
    mutationFn: () => Api.changePassword(current, next),
    onSuccess: () => {
      router.back();
      tell('Your password is changed');
    },
  });
  return (
    <Screen>
      <Field label="Current password" value={current} onChangeText={setCurrent} secureTextEntry autoCapitalize="none" autoComplete="current-password" textContentType="password" />
      <Field label="New password" value={next} onChangeText={setNext} secureTextEntry autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" hint="At least 8 characters" error={next && next.length < 8 ? 'Use at least 8 characters' : null} />
      {save.isError && <Notice tone="bad">{save.error.message}</Notice>}
      <Button title="Change password" busy={save.isPending} disabled={!current || next.length < 8} onPress={() => save.mutate()} />
    </Screen>
  );
}
