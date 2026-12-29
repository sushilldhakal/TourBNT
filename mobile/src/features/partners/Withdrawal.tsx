import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { explainWithdrawal, getWithdrawalStatus } from '@/api/work/partners';
import { Button, Field, Notice } from '@/components/ui';
import { space } from '@/theme';
import { FormSheet } from './FormSheet';
import { businessKey, MINE } from './keys';
import { isFullExplanation } from './logic';

export const EXPLAIN_HINT = "Write what happened, when, and why you can't keep the booking. At least 80 characters.";

/** After cancelling a confirmed deal: the warning, and the form that lifts a hold on the account. */
export function WithdrawalNotice({ business }: { business: string }) {
  const { data } = useQuery({ queryKey: businessKey(business, 'withdrawal'), queryFn: () => getWithdrawalStatus(business) });
  const [open, setOpen] = useState(false);
  if (!data?.warning) return null;
  const onHold = data.holdReason === 'insufficient_withdrawal_evidence';
  return (
    <View style={{ gap: space.s }}>
      <Notice tone={onHold ? 'bad' : 'warn'}>{data.warning}</Notice>
      {onHold && <Button kind="danger" title="Explain the cancellation" onPress={() => setOpen(true)} />}
      {open && <ExplainSheet business={business} onClose={() => setOpen(false)} />}
    </View>
  );
}

function ExplainSheet({ business, onClose }: { business: string; onClose: () => void }) {
  const [text, setText] = useState('');
  return (
    <FormSheet
      title="Why did you cancel the approved deal?"
      onClose={onClose}
      action="Send explanation"
      ready={isFullExplanation(text)}
      keys={[businessKey(business), MINE]}
      onSubmit={async () => {
        const result = await explainWithdrawal(business, text.trim());
        return [result.restored ? 'Your account is approved again' : 'Still not enough detail', result.warning];
      }}
    >
      <Field multiline label="Explanation" value={text} onChangeText={setText} hint={EXPLAIN_HINT} />
    </FormSheet>
  );
}
