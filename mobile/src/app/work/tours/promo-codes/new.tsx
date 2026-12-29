import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { addPromoCode, getPromoTours } from '@/api/work/library';
import { DateField, MultiSelect, NumberField, Select } from '@/components/form';
import { Text } from '@/components/Text';
import { Button, Field, Notice, Screen } from '@/components/ui';
import { workScreen } from '@/components/work';
import { cleanCode, promoInput, type PromoForm, promoProblem } from '@/features/library/logic';
import { today } from '@/lib/format';

function NewPromoCode() {
  const client = useQueryClient();
  const [form, setForm] = useState<PromoForm>({ code: '', description: '', discountType: 'percentage', discountValue: 10, maxDiscountAmount: null, minBookingAmount: null, maxUses: null, starts: null, ends: null, tourIds: [] });
  const set = (part: Partial<PromoForm>) => setForm((f) => ({ ...f, ...part }));
  const tours = useQuery({ queryKey: ['me', 'work', 'library', 'promo-tours'], queryFn: getPromoTours });
  const problem = promoProblem(form);
  const save = useMutation({
    mutationFn: () => addPromoCode(promoInput(form)),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['me', 'work', 'library', 'promo-codes'] });
      router.back();
    },
  });
  const percent = form.discountType === 'percentage';
  return (
    <Screen
      footer={(
        <>
          {save.isError ? <Notice tone="bad">{save.error.message}</Notice> : !!problem && !!form.code && <Text kind="small" color="muted">{problem}</Text>}
          <Button title="Add promo code" busy={save.isPending} disabled={!!problem} onPress={() => save.mutate()} />
        </>
      )}
    >
      <Field label="Code" value={form.code} onChangeText={(code) => set({ code: cleanCode(code) })} autoCapitalize="characters" autoCorrect={false} placeholder="DASHAIN25" hint="Travellers type this when they book." />
      <Field label="Note (optional)" value={form.description} onChangeText={(description) => set({ description })} maxLength={300} />
      <Select label="Kind of discount" options={[{ value: 'percentage', label: 'Percentage' }, { value: 'fixed', label: 'Fixed amount' }]} value={form.discountType} onChange={(discountType) => set({ discountType })} />
      <NumberField label="Discount" prefix={percent ? '%' : '$'} value={form.discountValue} onChange={(discountValue) => set({ discountValue })} />
      {percent && <NumberField label="Largest discount" prefix="$" value={form.maxDiscountAmount} onChange={(maxDiscountAmount) => set({ maxDiscountAmount })} placeholder="No limit" />}
      <NumberField label="Smallest booking" prefix="$" value={form.minBookingAmount} onChange={(minBookingAmount) => set({ minBookingAmount })} placeholder="Any amount" />
      <MultiSelect label="Tours" options={(tours.data ?? []).map((t) => ({ value: t.id, label: t.title, text: t.code ?? undefined }))} value={form.tourIds} onChange={(tourIds) => set({ tourIds })} placeholder="All tours" error={tours.error?.message} />
      <NumberField whole label="Times it can be used" value={form.maxUses} onChange={(maxUses) => set({ maxUses })} placeholder="No limit" />
      <DateField clearable label="First day" value={form.starts} onChange={(starts) => set({ starts })} hint={form.starts ? undefined : 'Empty: from now on'} />
      <DateField clearable label="Last day" value={form.ends} min={form.starts ?? today()} onChange={(ends) => set({ ends })} hint={form.ends ? undefined : 'Empty: no end'} />
    </Screen>
  );
}

export default workScreen('/work/tours/promo-codes', 'New promo code', NewPromoCode);
