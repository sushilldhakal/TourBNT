import { useQuery } from '@tanstack/react-query';
import { type AdBillingModel, MAX_DURATION_MONTHS, MAX_VIEWS, MIN_VIEWS, priceAdOrder } from '@tourbnt/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { getMyBusinesses } from '@/api/work/common';
import { createAd, getAdPricing } from '@/api/work/partners';
import { NumberField } from '@/components/form';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Button, Field, Notice, Screen, SectionTitle } from '@/components/ui';
import { tell } from '@/lib/dialog';
import { appendFile, type LocalFile } from '@/lib/upload';
import { radius, space, useTheme } from '@/theme';
import { TargetFields } from './AdParts';
import { PhotoPick } from './FileFields';
import { useSubmit } from './FormSheet';
import { ADS, MINE, SUMMARY } from './keys';
import { grouped, isLink, price } from './logic';

export function AdNew() {
  const { business: id } = useLocalSearchParams<{ business: string }>();
  const mine = useQuery({ queryKey: MINE, queryFn: getMyBusinesses });
  const pricing = useQuery({ queryKey: [...ADS, 'pricing'], queryFn: getAdPricing });
  const home = mine.data?.find((b) => b.id === id)?.destinationId;
  const [form, setForm] = useState({ title: '', description: '', ctaLabel: '', ctaUrl: '' });
  const [model, setModel] = useState<AdBillingModel>('monthly');
  const [months, setMonths] = useState<number | null>(1);
  const [views, setViews] = useState<number | null>(10000);
  const [places, setPlaces] = useState<string[]>([]);
  const [types, setTypes] = useState<string[]>([]);
  const [image, setImage] = useState<LocalFile | null>(null);
  const { busy, error, submit } = useSubmit(ADS, SUMMARY);

  const wrongMonths = !months || months > MAX_DURATION_MONTHS;
  const wrongViews = model === 'per_view' && (!views || views < MIN_VIEWS || views > MAX_VIEWS);
  const bought = Math.ceil((views ?? 0) / 100) * 100;
  const field = (name: keyof typeof form) => ({ value: form[name], onChangeText: (text: string) => setForm({ ...form, [name]: text }) });

  const send = async () => {
    const done = await submit(async () => {
      const data = new FormData();
      data.append('businessPartnerId', id);
      for (const [key, value] of Object.entries(form)) data.append(key, value.trim());
      data.append('placementSlot', 'tour_sidebar');
      data.append('billingModel', model);
      data.append('durationMonths', String(months));
      if (model === 'per_view') data.append('viewQuota', String(bought));
      data.append('destinationIds', JSON.stringify(places));
      data.append('categoryIds', JSON.stringify(types));
      if (image) await appendFile(data, 'image', image);
      await createAd(data);
    });
    if (!done) return;
    router.back();
    tell('Your campaign is sent in', 'An admin checks it. It goes live once it is approved and paid.');
  };

  return (
    <Screen
      footer={(
        <>
          {error && <Notice tone="bad">{error}</Notice>}
          <Button title="Send for approval" busy={busy} disabled={!form.title.trim() || !isLink(form.ctaUrl) || wrongMonths || wrongViews} onPress={() => void send()} />
        </>
      )}
    >
      <Text color="muted">Your ad shows on tours and searches connected to your places, never on unrelated pages.</Text>
      <Field label="Title" {...field('title')} placeholder="Handmade pashmina in Lakeside" />
      <Field multiline label="Short description" {...field('description')} />
      <PhotoPick label="Photo" file={image} onChange={setImage} hint="JPG or PNG, up to 5 MB" />
      <Field label="Link" {...field('ctaUrl')} keyboardType="url" autoCapitalize="none" autoCorrect={false} placeholder="https://" error={form.ctaUrl.length > 8 && !isLink(form.ctaUrl) ? 'Start with https://' : null} />
      <Field label="Words on the button (optional)" {...field('ctaLabel')} placeholder="Visit the shop" />

      <SectionTitle title="Who sees it" />
      <TargetFields home={home} places={places} types={types} onPlaces={setPlaces} onTypes={setTypes} />
      {!home && !places.length && !types.length && <Notice tone="warn">Choose at least one place or tour type. Without one there is no page to show your ad on.</Notice>}

      <SectionTitle title="Plan" />
      <QueryView query={pricing}>
        {(p) => (
          <>
            <Plan on={model === 'monthly'} title="By the month" text={`${price(p.monthlyPrice, p.currency)} a month, any number of views`} onPress={() => setModel('monthly')} />
            <Plan on={model === 'per_view'} title="By views" text={`${price(p.pricePer100Views, p.currency)} for 100 views`} onPress={() => setModel('per_view')} />
            {model === 'per_view' && (
              <NumberField whole label="Views" value={views} onChange={setViews} error={wrongViews ? `From ${MIN_VIEWS} to ${grouped(MAX_VIEWS)}` : null} hint={bought !== views ? `Rounded up to ${grouped(bought)}` : undefined} />
            )}
            <NumberField whole label={model === 'monthly' ? 'Months' : 'Use them within (months)'} value={months} onChange={setMonths} error={wrongMonths ? `From 1 to ${MAX_DURATION_MONTHS}` : null} />
            {!wrongMonths && !wrongViews && (
              <View>
                <Text kind="title">{price(priceAdOrder({ billingModel: model, durationMonths: months!, viewQuota: bought }, p), p.currency)}</Text>
                <Text kind="small" color="muted">You pay after approval. Your ad goes live once the payment is confirmed.</Text>
              </View>
            )}
          </>
        )}
      </QueryView>
    </Screen>
  );
}

function Plan({ on, title, text, onPress }: { on: boolean; title: string; text: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      onPress={onPress}
      style={({ pressed }) => ({ borderWidth: 2, borderColor: on ? theme.primary : theme.line, backgroundColor: on ? theme.primarySoft : theme.surface, borderRadius: radius.m, padding: space.m, opacity: pressed ? 0.7 : 1 })}
    >
      <Text kind="strong">{title}</Text>
      <Text kind="small">{text}</Text>
    </Pressable>
  );
}
