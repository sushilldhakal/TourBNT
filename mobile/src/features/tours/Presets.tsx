import { useQuery } from '@tanstack/react-query';
import { type Href, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { applyPreset, createPreset, getPresets, type Preset, type PresetKind, type PresetOption } from '@/api/work/tours';
import { NumberField, Select, Toggle } from '@/components/form';
import { Sheet } from '@/components/Sheet';
import { Text } from '@/components/Text';
import { Button, Card, Field, Notice, styles } from '@/components/ui';
import { KEY, type PartProps, type SetForm } from './shared';
import { type FormDay, presetDates, type PresetDates, presetDays, presetDiscount, presetOption, presetText } from './tourForm';

export function usePresets(userId: string, kind: PresetKind) {
  const query = useQuery({ queryKey: [...KEY, 'choices', 'presets', kind], queryFn: () => getPresets(userId, kind) });
  const { refetch } = query;
  // They are made and changed on another screen.
  useFocusEffect(useCallback(() => void refetch(), [refetch]));
  return query;
}

type NewKind = 'pax' | 'discount' | 'pricing';

/** Chooses a saved preset and fills it in, or saves a new one first. */
export function PresetSelect({ userId, kind, label, describe, onUse, hint, skip = [] }: {
  userId: string; kind: NewKind; label: string; describe: (preset: Preset) => string; onUse: (preset: Preset) => void; hint?: string; skip?: string[];
}) {
  const presets = usePresets(userId, kind);
  const [chosen, setChosen] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  const list = (presets.data ?? []).filter((p) => !skip.includes(p.id));
  const use = (preset: Preset) => {
    setChosen(preset.id);
    onUse(preset);
  };
  return (
    <View style={{ gap: 8 }}>
      <Select
        label={label}
        options={list.map((p) => ({ value: p.id, label: p.name, text: describe(p) }))}
        value={list.some((p) => p.id === chosen) ? chosen : null}
        onChange={(id) => use(list.find((p) => p.id === id)!)}
        placeholder={presets.isPending ? 'Loading' : list.length ? 'Choose a preset to fill this in' : skip.length ? 'All your presets are added' : 'No presets yet'}
        disabled={!list.length}
        hint={hint}
      />
      <View style={styles.row}><Button kind="plain" title="New preset" onPress={() => setMaking(true)} /></View>
      {making && <NewPreset userId={userId} kind={kind} onClose={() => setMaking(false)} onMade={(preset) => { setMaking(false); void presets.refetch(); use(preset); }} />}
    </View>
  );
}

const NAMES: Record<NewKind, string> = { pax: 'New group size preset', discount: 'New discount preset', pricing: 'New price options preset' };

function NewPreset({ userId, kind, onClose, onMade }: { userId: string; kind: NewKind; onClose: () => void; onMade: (preset: Preset) => void }) {
  const [name, setName] = useState('');
  const [min, setMin] = useState<number | null>(1);
  const [max, setMax] = useState<number | null>(kind === 'pricing' ? 50 : 10);
  const [perPerson, setPerPerson] = useState(true);
  const [type, setType] = useState<'percentage' | 'price'>('percentage');
  const [value, setValue] = useState<number | null>(null);
  const [option, setOption] = useState('Adult');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const problem = !name.trim() ? 'Give the preset a name.'
      : kind === 'discount' && !value ? 'The discount has to be more than 0.'
      : kind === 'discount' && type === 'percentage' && value! > 100 ? "A discount can't be more than 100%."
      : kind !== 'discount' && (min || 1) > (max || 1) ? 'The largest number is smaller than the smallest.' : null;
    setError(problem);
    if (problem) return;
    const range = { min: min || 1, max: max || 1 };
    setBusy(true);
    try {
      onMade(await createPreset(userId, kind, {
        name: name.trim(),
        ...(kind === 'pax' ? { minSize: range.min, maxSize: range.max, pricePerPerson: perPerson } : {}),
        ...(kind === 'discount' ? { type, value: value! } : {}),
        ...(kind === 'pricing' ? { options: [{ name: option.trim() || 'Adult', category: 'adult', basePrice: value ?? 0, paxRange: range, discountEnabled: false, isActive: true } as PresetOption] } : {}),
      }));
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Sheet open onClose={onClose} title={NAMES[kind]} footer={<Button title="Save and use" busy={busy} onPress={save} />}>
      <Field label="Name" value={name} onChangeText={setName} placeholder={{ pax: 'Small group', discount: 'Early bird', pricing: 'Adult prices' }[kind]} />
      {kind === 'pricing' && <Field label="Who it is for" value={option} onChangeText={setOption} />}
      {kind === 'pricing' && <NumberField label="Price" prefix="US$" value={value} onChange={setValue} />}
      {kind === 'discount' && <Select label="Kind of discount" options={[{ value: 'percentage', label: 'Percent' }, { value: 'price', label: 'Fixed amount' }]} value={type} onChange={setType} />}
      {kind === 'discount' && <NumberField label={type === 'percentage' ? 'Percent off' : 'Amount off'} prefix={type === 'percentage' ? '%' : 'US$'} value={value} onChange={setValue} />}
      {kind !== 'discount' && <NumberField whole label="Smallest group" value={min} onChange={setMin} />}
      {kind !== 'discount' && <NumberField whole label="Largest group" value={max} onChange={setMax} />}
      {kind === 'pax' && <Toggle label="Price per person" value={perPerson} onChange={setPerPerson} />}
      {!!error && <Notice tone="bad">{error}</Notice>}
    </Sheet>
  );
}

const TEXTS = { description: 'Description', include: 'Included', exclude: 'Not included', outline: 'Route overview' } as const;
type TextKey = keyof typeof TEXTS;
type Texts = Partial<Record<TextKey, unknown>> & { content?: unknown };
interface TemplateParts {
  pricingPresetId?: string;
  datePresetId?: string;
  paxPresetId?: string;
  discountPresetId?: string;
  itineraryPresetId?: string;
  descriptionPresetId?: string;
  includePresetId?: string;
  excludePresetId?: string;
  defaultCategoryId?: string;
  defaultDestinationId?: string;
}

async function fillText(userId: string, id: string, key: TextKey | undefined, set: SetForm) {
  const found = await applyPreset<Texts>(userId, 'content', id);
  // The preset knows which text it is; a template says where it goes.
  const target = key ?? (Object.keys(TEXTS) as TextKey[]).find((k) => found[k] !== undefined);
  if (!target) throw new Error('This preset has no text for a tour.');
  set(target, presetText(found.content));
  return TEXTS[target];
}
async function fillDays(userId: string, id: string, set: SetForm) {
  const found = await applyPreset<{ itinerary?: Partial<FormDay>[]; outline?: unknown }>(userId, 'itinerary', id);
  set('itinerary', presetDays(found.itinerary ?? []));
  if (found.outline) set('outline', presetText(found.outline));
}

/** A template is a set of other presets. One that is gone is left out, the rest is still filled in. */
async function fillTemplate(userId: string, id: string, set: SetForm, categoryName: (id: string) => string): Promise<string[]> {
  const t = await applyPreset<TemplateParts>(userId, 'tour-template', id);
  if (t.defaultCategoryId) set('category', [{ id: t.defaultCategoryId, name: categoryName(t.defaultCategoryId) }]);
  if (t.defaultDestinationId) set('destination', t.defaultDestinationId);
  const failed: string[] = [];
  const part = async (name: string, presetId: string | undefined, fill: (presetId: string) => Promise<unknown>) => {
    if (presetId) await fill(presetId).catch(() => failed.push(name));
  };
  await part('prices', t.pricingPresetId, async (p) => {
    const { pricingOptions } = await applyPreset<{ pricingOptions?: PresetOption[] }>(userId, 'pricing', p);
    set('pricing', (now) => ({ ...now, pricingOptionsEnabled: true, pricingOptions: (pricingOptions ?? []).map(presetOption) }));
  });
  await part('dates', t.datePresetId, async (p) => {
    const { tourDates } = await applyPreset<{ tourDates: PresetDates }>(userId, 'date', p);
    set('dates', (now) => presetDates(now, tourDates));
  });
  await part('group size', t.paxPresetId, async (p) => {
    const { minSize, maxSize, pricePerPerson } = await applyPreset<{ minSize: number; maxSize: number; pricePerPerson: boolean }>(userId, 'pax', p);
    set('pricing', (now) => ({ ...now, minSize, maxSize, pricePerPerson }));
  });
  await part('discount', t.discountPresetId, async (p) => {
    const found = await applyPreset<{ type: string; value: number; dateRange?: { from?: string; to?: string } }>(userId, 'discount', p);
    set('pricing', (now) => ({ ...now, discount: presetDiscount(now.discount, found) }));
  });
  await part('days', t.itineraryPresetId, (p) => fillDays(userId, p, set));
  await part('description', t.descriptionPresetId, (p) => fillText(userId, p, 'description', set));
  await part('included', t.includePresetId, (p) => fillText(userId, p, 'include', set));
  await part('not included', t.excludePresetId, (p) => fillText(userId, p, 'exclude', set));
  return failed;
}

export function Presets({ set, userId, categoryName }: Pick<PartProps, 'set' | 'userId'> & { categoryName: (id: string) => string }) {
  const templates = usePresets(userId, 'tour-template');
  const texts = usePresets(userId, 'content');
  const days = usePresets(userId, 'itinerary');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ good: boolean; text: string } | null>(null);
  const none = !templates.data?.length && !texts.data?.length && !days.data?.length;

  const run = async (work: () => Promise<string>) => {
    setBusy(true);
    setResult(null);
    try {
      setResult({ good: true, text: await work() });
    } catch (e) {
      setResult({ good: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const pick = (label: string, list: Preset[] | undefined, use: (preset: Preset) => Promise<string>, describe?: (preset: Preset) => string | undefined) => !!list?.length && (
    <Select label={label} disabled={busy} options={list.map((p) => ({ value: p.id, label: p.name, text: describe?.(p) }))} value={null} onChange={(id) => run(() => use(list.find((p) => p.id === id)!))} placeholder="Choose one to fill it in" />
  );
  return (
    <>
      <Text color="muted">Saved parts of a tour. Choosing one replaces what is in that part now; nothing is saved until you save the tour.</Text>
      {!!result && <Notice tone={result.good ? 'good' : 'bad'}>{result.text}</Notice>}
      {none && !templates.isPending && !texts.isPending && !days.isPending && <Card><Text>No presets yet.</Text></Card>}
      {pick('Whole tour', templates.data, async (p) => {
        const failed = await fillTemplate(userId, p.id, set, categoryName);
        return failed.length ? `${p.name} filled in, except ${failed.join(', ')}.` : `${p.name} filled in.`;
      })}
      {pick('Text', texts.data, async (p) => `${await fillText(userId, p.id, undefined, set)} filled in.`, (p) => TEXTS[p.contentType as TextKey] ?? p.contentType)}
      {pick('Days', days.data, async (p) => {
        await fillDays(userId, p.id, set);
        return `${p.name} filled in as the itinerary.`;
      })}
      <Button kind="soft" title="Manage presets" onPress={() => router.push('/work/tours/settings' as Href)} />
    </>
  );
}
