import * as WebBrowser from 'expo-web-browser';
import { FileText } from 'lucide-react-native';
import { type ReactElement, useState } from 'react';
import { View } from 'react-native';
import type { BusinessPartner } from '@/api/work/common';
import { setTargeting, updateBusiness } from '@/api/work/partners';
import { MultiSelect, NumberField } from '@/components/form';
import { ListRow } from '@/components/ListRow';
import { Text } from '@/components/Text';
import { Button, Field, Loading, Notice, Screen, SectionTitle } from '@/components/ui';
import type { BusinessType } from '@/lib/access';
import { isEmail, words } from '@/lib/format';
import { appendFile, type LocalFile } from '@/lib/upload';
import { space } from '@/theme';
import { FormSheet, useFresh, useSubmit } from './FormSheet';
import { PaperField, PhotoPick } from './FileFields';
import { MINE, PARTNERS } from './keys';
import { KINDS, splitList } from './logic';
import { PAPERS } from './papers';
import { PlaceSelect, useChoices } from './PlaceSelect';
import type { TabProps } from './Workspace';

type Detail = { key: string; label: string; kind: 'text' | 'number' | 'list' | 'long' };
const ROOMS: Detail[] = [{ key: 'roomCount', label: 'Number of rooms', kind: 'number' }, { key: 'amenities', label: 'What you offer', kind: 'list' }];
const DETAILS: Record<BusinessType, Detail[]> = {
  hotel: ROOMS,
  guesthouse: ROOMS,
  restaurant: [{ key: 'cuisine', label: 'Cuisine', kind: 'text' }, { key: 'seatingCapacity', label: 'Seats', kind: 'number' }],
  guide: [{ key: 'languages', label: 'Languages', kind: 'list' }, { key: 'certifications', label: 'Certificates', kind: 'long' }],
  transport: [{ key: 'vehicleTypes', label: 'Vehicles', kind: 'list' }, { key: 'capacity', label: 'Passengers in total', kind: 'number' }],
  advertiser: [],
};
const PLACES_HINT: Partial<Record<BusinessType, string>> = {
  transport: 'Every place you drive to or from. Operators find you only for days in these places.',
  guide: 'Only where you really guide. Operators find you only for days in these places.',
};
const asText = (value: unknown) => (Array.isArray(value) ? value.join(', ') : value == null ? '' : String(value));

export function ProfileTab({ business, head }: TabProps) {
  return useFresh(MINE) ? <BusinessProfile business={business} head={head} /> : <Screen>{head}<Loading /></Screen>;
}

/** What travellers and operators see of a business, and its papers. */
export function BusinessProfile({ business: b, head }: { business: BusinessPartner; head?: ReactElement }) {
  const fields = DETAILS[b.type];
  const details = b.details ?? {};
  const severalPlaces = b.type !== 'guesthouse' && b.type !== 'advertiser';
  const { places } = useChoices();
  const [form, setForm] = useState({
    name: b.name, description: b.description ?? '', email: b.email ?? '', phone: b.phone ?? '', website: b.website ?? '',
    address: b.address?.address ?? '', city: b.address?.city ?? '', country: b.address?.country ?? '',
  });
  const [more, setMore] = useState<Record<string, string>>(() => Object.fromEntries(fields.map((f) => [f.key, asText(details[f.key])])));
  const [place, setPlace] = useState(b.destinationId ?? null);
  const [others, setOthers] = useState(b.serviceDestinationIds ?? []);
  const [logo, setLogo] = useState<LocalFile | null>(null);
  const [cover, setCover] = useState<LocalFile | null>(null);
  const [saved, setSaved] = useState('');
  const [adding, setAdding] = useState(false);
  const { busy, error, submit } = useSubmit(MINE, PARTNERS);
  const field = (name: keyof typeof form) => ({ value: form[name], onChangeText: (text: string) => setForm({ ...form, [name]: text }) });
  // Tells whether anything was changed after saving.
  const written = JSON.stringify([form, more, place, others]);

  const save = () => submit(async () => {
    const { address, city, country, ...plain } = form;
    const next: Record<string, unknown> = { ...details };
    for (const f of fields) {
      const text = more[f.key];
      // Untouched details keep their own shape: a cuisine can be saved as a list.
      if (text === asText(details[f.key])) continue;
      next[f.key] = f.kind === 'list' ? splitList(text) : f.kind === 'number' ? (text ? Number(text) : undefined) : text || undefined;
    }
    const data = new FormData();
    for (const [key, value] of Object.entries(plain)) data.append(key, value.trim());
    data.append('address', JSON.stringify({ ...b.address, address, city, country }));
    data.append('details', JSON.stringify(next));
    data.append('destinationId', place ?? '');
    if (logo) await appendFile(data, 'logo', logo);
    if (cover) await appendFile(data, 'coverImage', cover);
    await updateBusiness(b.id, data);
    if (severalPlaces) await setTargeting(b.id, { destinationIds: others.filter((id) => id !== place) });
    setLogo(null);
    setCover(null);
    setSaved(written);
  });

  const wrongEmail = form.email.trim() !== '' && !isEmail(form.email);
  return (
    <Screen
      footer={(
        <>
          {error && <Notice tone="bad">{error}</Notice>}
          {saved === written && !logo && !cover && <Notice tone="good">Your profile is saved.</Notice>}
          <Button title="Save profile" busy={busy} disabled={!form.name.trim() || wrongEmail} onPress={() => void save()} />
        </>
      )}
    >
      {head}
      <Field label="Name" {...field('name')} />
      <Field multiline label="Description" {...field('description')} />
      <PhotoPick label="Cover photo" saved={b.coverImage} file={cover} onChange={setCover} hint="The large photo on your public page. JPG or PNG." />
      <PhotoPick square label="Logo" saved={b.logo} file={logo} onChange={setLogo} />

      <SectionTitle title="Contact" />
      <Field label="Email" {...field('email')} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} error={wrongEmail ? "This doesn't look like an email address" : null} />
      <Field label="Phone" {...field('phone')} keyboardType="phone-pad" />
      <Field label="Website" {...field('website')} keyboardType="url" autoCapitalize="none" autoCorrect={false} placeholder="https://" />
      <Field label="Street" {...field('address')} />
      <Field label="City" {...field('city')} />
      <Field label="Country" {...field('country')} />

      <SectionTitle title="Places" />
      <PlaceSelect
        canSuggest
        label={severalPlaces ? 'Home destination' : 'Destination'}
        value={place}
        onChange={setPlace}
        hint={b.type === 'guesthouse' ? 'A guesthouse is in one place. Operators find you only for days there.' : 'Where you are based.'}
      />
      {severalPlaces && (
        <MultiSelect
          label="Other destinations you serve"
          options={places.filter((p) => p.value !== place)}
          value={others.filter((id) => id !== place)}
          onChange={setOthers}
          hint={PLACES_HINT[b.type] ?? 'Where you have another branch. Operators find you only for days in these places.'}
        />
      )}

      {fields.length > 0 && <SectionTitle title={`${KINDS[b.type].label} details`} />}
      {fields.map((f) => {
        const change = (text: string) => setMore({ ...more, [f.key]: text });
        return f.kind === 'number'
          ? <NumberField key={f.key} whole label={f.label} value={more[f.key] ? Number(more[f.key]) : null} onChange={(n) => change(n === null ? '' : String(n))} />
          : <Field key={f.key} label={f.label} value={more[f.key]} onChangeText={change} multiline={f.kind === 'long'} hint={f.kind === 'list' ? 'Put a comma between them' : undefined} />;
      })}

      <View>
        <SectionTitle title="Papers" action="Add" onAction={() => setAdding(true)} />
        <Text kind="small" color="muted">Only you and the TourBNT team can see these.</Text>
        {b.documents?.map((d) => (
          <ListRow key={d.id} icon={FileText} title={PAPERS.find((p) => p.name === d.docType)?.label ?? words(d.docType)} text={d.originalFilename} onPress={() => void WebBrowser.openBrowserAsync(d.url)} />
        ))}
        {!b.documents?.length && <Text color="muted" style={{ paddingVertical: space.m }}>No papers sent yet.</Text>}
      </View>
      {adding && <PapersSheet business={b.id} onClose={() => setAdding(false)} />}
    </Screen>
  );
}

function PapersSheet({ business, onClose }: { business: string; onClose: () => void }) {
  const [files, setFiles] = useState<Record<string, LocalFile[]>>({});
  return (
    <FormSheet
      title="Add papers"
      onClose={onClose}
      action="Send"
      ready={Object.values(files).some((list) => list.length > 0)}
      keys={[MINE]}
      onSubmit={async () => {
        const data = new FormData();
        for (const [name, list] of Object.entries(files)) for (const file of list) await appendFile(data, name, file);
        await updateBusiness(business, data);
      }}
    >
      {[...PAPERS, { name: 'other', label: 'Something else' }].map((p) => (
        <PaperField key={p.name} label={p.label} max={3} files={files[p.name] ?? []} onChange={(list) => setFiles({ ...files, [p.name]: list })} />
      ))}
    </FormSheet>
  );
}
