import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type Href, router, Stack, useLocalSearchParams } from 'expo-router';
import { Ban, Check, FolderTree, type LucideIcon, MapPin, Pencil, Plus, Power, Trash2, X } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import * as Library from '@/api/work/library';
import { DocEditor } from '@/components/DocEditor';
import { Filters, PhotoField, SearchField, Select, Toggle, useSettled } from '@/components/form';
import { ListRow } from '@/components/ListRow';
import { PagedList } from '@/components/PagedList';
import { QueryView } from '@/components/QueryView';
import { RichText } from '@/components/RichText';
import { Sheet } from '@/components/Sheet';
import { Text } from '@/components/Text';
import { Button, Card, Empty, Field, Notice, Pill, Screen, styles } from '@/components/ui';
import { type Action, HeaderAdd, Lines, More, StatusPill, useAct, workScreen } from '@/components/work';
import { moment, plural } from '@/lib/format';
import { toPlainText } from '@/lib/richText';
import { useSession } from '@/store/session';
import { radius, space, useTheme } from '@/theme';
import { fromHit, MIN_REASON, needsReason, placeOf } from './logic';
import { MapField, MapView } from './MapView';
import { Tick } from './PickList';

// Destinations and categories work the same way; only the form and a few words differ.

const KINDS: Record<Library.CatalogKind, { path: '/work/tours/destination' | '/work/tours/categories'; titles: string; one: string; icon: LucideIcon }> = {
  destinations: { path: '/work/tours/destination', titles: 'Destinations', one: 'destination', icon: MapPin },
  categories: { path: '/work/tours/categories', titles: 'Categories', one: 'category', icon: FolderTree },
};
const KEY = ['me', 'work', 'library'];
/** Tour forms and the dashboard's counts use these too. */
const WORK = ['me', 'work'];

function useCatalog(kind: Library.CatalogKind) {
  const admin = useSession().user?.roles === 'admin';
  return { admin, query: useQuery({ queryKey: [...KEY, kind], queryFn: () => Library.getCatalog(kind, admin) }) };
}

/** In lists only what is out of the ordinary, so names keep their room. */
function State({ entry, full }: { entry: Library.CatalogEntry; full?: boolean }) {
  if (entry.approvalStatus !== 'approved') return <StatusPill status={entry.approvalStatus} label={entry.approvalStatus === 'pending' ? 'Waiting' : undefined} />;
  if (entry.isActive === false) return <Pill tone="calm" label="Off" />;
  return full ? <StatusPill status="approved" /> : null;
}

function RejectSheet({ kind, entry, onClose }: { kind: Library.CatalogKind; entry: Library.CatalogEntry; onClose: () => void }) {
  const client = useQueryClient();
  const [reason, setReason] = useState('');
  const reject = useMutation({
    mutationFn: () => Library.rejectCatalogEntry(kind, entry.id, reason.trim()),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: WORK });
      onClose();
    },
  });
  return (
    <Sheet open onClose={onClose} title={`Reject ${entry.name}`} footer={<Button kind="danger" title="Reject" busy={reject.isPending} disabled={!reason.trim()} onPress={() => reject.mutate()} />}>
      <Field label="Reason" multiline value={reason} onChangeText={setReason} placeholder="What has to change" hint="The person who suggested it sees this." />
      {reject.isError && <Notice tone="bad">{reject.error.message}</Notice>}
    </Sheet>
  );
}

/** One that sellers or tours use can't be deleted; this shows who they are. */
function DeleteSheet({ kind, entry, onClose, onDeleted }: { kind: Library.CatalogKind; entry: Library.CatalogEntry; onClose: () => void; onDeleted?: () => void }) {
  const client = useQueryClient();
  const usage = useQuery({ queryKey: [...KEY, kind, entry.id, 'usage'], queryFn: () => Library.getUsage(kind, entry.id), staleTime: 0, gcTime: 0 });
  const remove = useMutation({
    mutationFn: () => Library.deleteCatalogEntry(kind, entry.id),
    onSuccess: () => {
      onClose();
      onDeleted?.();
      void client.invalidateQueries({ queryKey: WORK });
    },
  });
  const free = usage.data && !usage.data.sellerCount && !usage.data.tourCount;
  return (
    <Sheet open onClose={onClose} title={`Delete ${entry.name}`} footer={free ? <Button kind="danger" icon={Trash2} title={`Delete this ${KINDS[kind].one}`} busy={remove.isPending} onPress={() => remove.mutate()} /> : undefined}>
      <QueryView query={usage}>
        {(u) => free ? <Notice tone="good">Nobody uses it. Deleting it can&apos;t be undone.</Notice> : (
          <>
            <Notice tone="warn">It is in use, so it can&apos;t be deleted. It first has to be taken out of these lists and tours.</Notice>
            {u.sellers.length > 0 && (
              <View style={{ gap: space.s }}>
                <Text kind="strong">{plural(u.sellerCount, 'operator')}</Text>
                {u.sellers.map((s) => <View key={s.id}><Text>{s.name}</Text><Text kind="small" color="muted">{s.email}</Text></View>)}
              </View>
            )}
            {u.tours.length > 0 && (
              <View style={{ gap: space.s }}>
                <Text kind="strong">{plural(u.tourCount, 'tour')}</Text>
                {u.tours.map((t) => <View key={t.id}><Text>{t.title}</Text><Text kind="small" color="muted">{[t.code, t.sellerNames.join(', ')].filter(Boolean).join(' · ')}</Text></View>)}
              </View>
            )}
          </>
        )}
      </QueryView>
      {remove.isError && <Notice tone="bad">{remove.error.message}</Notice>}
    </Sheet>
  );
}

/** What can be done with an entry, and the sheets that takes. `gone` runs once it is no longer in the list. */
function useActions(kind: Library.CatalogKind, admin: boolean, gone?: () => void) {
  const act = useAct(WORK);
  const [asking, setAsking] = useState<{ what: 'reject' | 'delete'; entry: Library.CatalogEntry } | null>(null);
  const { path, one } = KINDS[kind];
  const actions = (entry: Library.CatalogEntry): Action[] => [
    ...(admin && entry.approvalStatus === 'pending' ? [
      { title: 'Approve', icon: Check, onPress: () => void act(() => Library.approveCatalogEntry(kind, entry.id)) },
      { title: 'Reject', icon: X, danger: true, onPress: () => setAsking({ what: 'reject', entry }) },
    ] : []),
    { title: 'Edit', icon: Pencil, onPress: () => router.push(`${path}/${entry.id}/edit` as Href) },
    ...(admin ? [{ title: 'Delete', icon: Trash2, danger: true, onPress: () => setAsking({ what: 'delete', entry }) }] : [
      ...(entry.approvalStatus === 'approved' ? [{ title: entry.isActive === false ? 'Switch on' : 'Switch off', icon: Power, onPress: () => void act(() => Library.toggleMyCatalogEntry(kind, entry.id)) }] : []),
      {
        title: 'Remove from my list', icon: Ban, danger: true,
        onPress: async () => {
          if (await act(() => Library.removeFromMyCatalog(kind, entry.id), { title: `Remove ${entry.name}?`, text: `You can add an approved ${one} again later. ${kind === 'destinations' ? 'One you suggested yourself stays here, switched off, once it was approved. Before that it is deleted.' : 'Tours keep the categories they have.'}`, action: 'Remove' })) gone?.();
        },
      },
    ]),
  ];
  const sheets = asking && (asking.what === 'reject'
    ? <RejectSheet kind={kind} entry={asking.entry} onClose={() => setAsking(null)} />
    : <DeleteSheet kind={kind} entry={asking.entry} onClose={() => setAsking(null)} onDeleted={gone} />);
  return { actions, sheets };
}

type Shown = 'all' | Library.CatalogEntry['approvalStatus'];

function CatalogList({ kind }: { kind: Library.CatalogKind }) {
  const { path, titles, one, icon } = KINDS[kind];
  const { admin, query } = useCatalog(kind);
  const { actions, sheets } = useActions(kind, admin);
  const [shown, setShown] = useState<Shown>('all');
  const [search, setSearch] = useState('');
  const add = () => router.push(`${path}/new` as Href);
  return (
    <Screen onRefresh={query.refetch}>
      <HeaderAdd label={`New ${one}`} onPress={add} />
      <QueryView query={query}>
        {(all) => {
          const needle = search.trim().toLowerCase();
          const list = all.filter((e) => (shown === 'all' || e.approvalStatus === shown) && (!needle || `${e.name} ${placeOf(e)}`.toLowerCase().includes(needle)));
          const count = (s: Shown) => (s === 'all' ? all.length : all.filter((e) => e.approvalStatus === s).length);
          const tabs = ([['all', 'All'], ['pending', 'Waiting'], ['approved', 'Approved'], ['rejected', 'Rejected']] as const).map(([value, label]) => ({ value, label: `${label} (${count(value)})` }));
          return (
            <>
              {!admin && <Button kind="soft" icon={Plus} title={`Add existing ${titles.toLowerCase()}`} onPress={() => router.push(`${path}/existing` as Href)} />}
              {all.length > 0 && <SearchField value={search} onChange={setSearch} placeholder={`Search ${titles.toLowerCase()}`} />}
              {all.length > 0 && <Filters options={tabs} value={shown} onChange={setShown} />}
              {list.length > 0 ? (
                <View>
                  {list.map((e) => (
                    <ListRow key={e.id} title={e.name} image={e.photo} onPress={() => router.push(`${path}/${e.id}` as Href)} action={<More title={e.name} actions={actions(e)} />}
                      text={[placeOf(e) || toPlainText(e.description), admin && e.approvalStatus === 'pending' && e.createdBy?.name && `By ${e.createdBy.name}`].filter(Boolean).join('\n')} end={<State entry={e} />} />
                  ))}
                </View>
              ) : all.length > 0 ? <Empty icon={icon} title="Nothing found" text="Try another word or filter." />
                : <Empty icon={icon} title={`No ${titles.toLowerCase()} yet`} text={admin ? undefined : `Add the ones your tours use, or suggest a new ${one}.`} action={`New ${one}`} onAction={add} />}
            </>
          );
        }}
      </QueryView>
      {sheets}
    </Screen>
  );
}

function CatalogDetail({ kind }: { kind: Library.CatalogKind }) {
  const { icon, one } = KINDS[kind];
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { admin, query } = useCatalog(kind);
  const { actions, sheets } = useActions(kind, admin, () => router.back());
  return (
    <Screen onRefresh={query.refetch}>
      <QueryView query={query}>
        {(all) => {
          const e = all.find((x) => x.id === id);
          if (!e) return <Empty icon={icon} title={`This ${one} is not in the list any more`} />;
          return (
            <>
              <Stack.Screen options={{ title: e.name }} />
              {!!e.photo && <Image source={e.photo} contentFit="cover" style={{ width: '100%', aspectRatio: 1.7, borderRadius: radius.m, backgroundColor: theme.sunken }} />}
              <View style={{ gap: space.xs }}>
                <State full entry={e} />
                <Text kind="title">{e.name}</Text>
                {!!placeOf(e) && <Text color="muted">{placeOf(e)}</Text>}
              </View>
              {!!e.rejectionReason && e.approvalStatus === 'rejected' && <Notice tone="bad">Rejected: {e.rejectionReason}</Notice>}
              {e.approvalStatus === 'pending' && !admin && <Notice tone="warn">An admin has to approve it before you can use it in a tour.</Notice>}
              {!!e.description && <RichText content={e.description} />}
              {admin && (
                <Card>
                  <Lines rows={[['Suggested by', e.createdBy?.name], ['Email', e.createdBy?.email], ['Submitted', moment(e.submittedAt)], ['Reason', e.reason || (e.approvalStatus === 'pending' ? 'None given' : '')]]} />
                  {!!e.createdBy?.name && <Button kind="soft" title="Open their account" onPress={() => router.push(`/work/users/edit/${e.createdBy!.id}` as Href)} />}
                </Card>
              )}
              {e.latitude != null && e.longitude != null && <MapView latitude={e.latitude} longitude={e.longitude} />}
              {actions(e).map((a) => <Button key={a.title} kind={a.danger ? 'danger' : a.title === 'Approve' ? 'primary' : 'soft'} icon={a.icon} title={a.title} onPress={a.onPress} />)}
            </>
          );
        }}
      </QueryView>
      {sheets}
    </Screen>
  );
}

function CatalogEditor({ kind }: { kind: Library.CatalogKind }) {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { admin, query } = useCatalog(kind);
  if (!id) return <CatalogForm kind={kind} admin={admin} />;
  return (
    <QueryView query={query}>
      {(all) => {
        const entry = all.find((e) => e.id === id);
        return entry ? <><Stack.Screen options={{ title: `Edit ${entry.name}` }} /><CatalogForm key={id} kind={kind} admin={admin} entry={entry} /></> : <Screen><Empty icon={KINDS[kind].icon} title={`This ${KINDS[kind].one} is not in the list any more`} /></Screen>;
      }}
    </QueryView>
  );
}

const MAX_CATEGORY_TEXT = 500;

function CatalogForm({ kind, admin, entry }: { kind: Library.CatalogKind; admin: boolean; entry?: Library.CatalogEntry }) {
  const client = useQueryClient();
  const place = kind === 'destinations';
  const { one } = KINDS[kind];
  const [form, setForm] = useState({
    name: entry?.name ?? '', description: entry?.description ?? '', photo: entry?.photo ?? null, country: entry?.country ?? '', region: entry?.region ?? '', city: entry?.city ?? '',
    latitude: entry?.latitude ?? null, longitude: entry?.longitude ?? null, isActive: entry?.isActive ?? true,
  });
  const [reason, setReason] = useState('');
  const set = (change: Partial<typeof form>) => setForm((f) => ({ ...f, ...change }));
  const again = needsReason(entry?.approvalStatus, admin);
  const tooLong = !place && form.description.length > MAX_CATEGORY_TEXT;
  const missing = !form.name.trim() ? 'Fill in the name.' : !toPlainText(form.description).trim() ? 'Write a description.' : place && !form.country.trim() ? 'Fill in the country.' : place && (form.latitude == null || form.longitude == null) ? 'Put a pin on the map.'
    : tooLong ? 'Shorten the description.' : again && reason.trim().length < MIN_REASON ? `Say why, in at least ${MIN_REASON} characters.` : null;
  const save = useMutation({
    mutationFn: () => {
      const { latitude, longitude, isActive, country, region, city, ...text } = form;
      const input: Library.CatalogInput = {
        ...text, name: form.name.trim(), photo: form.photo ?? '', reason: reason.trim() || (entry?.reason ?? ''),
        ...(place && { country: country.trim(), region: region.trim(), city: city.trim(), ...(latitude != null && longitude != null && { latitude, longitude }), ...(admin && { isActive }) }),
      };
      return entry ? Library.updateCatalogEntry(kind, entry.id, input) : Library.addCatalogEntry(kind, input);
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: WORK });
      router.back();
    },
  });
  return (
    <Screen
      footer={(
        <>
          {save.isError ? <Notice tone="bad">{save.error.message}</Notice> : !!missing && <Text kind="small" color="muted">{missing}</Text>}
          <Button title={entry ? 'Save changes' : admin ? `Add ${one}` : 'Send for approval'} busy={save.isPending} disabled={!!missing} onPress={() => save.mutate()} />
        </>
      )}
    >
      {admin && !entry && <Notice>It first waits in the list, like the ones operators suggest. Approve it there to put it to use.</Notice>}
      {!admin && <Notice tone="warn">{entry && entry.approvalStatus !== 'pending' ? 'An admin reviews your change. Until then you can\'t use it in a tour.' : 'An admin reviews it before you can use it in a tour.'}</Notice>}
      <PhotoField label="Photo" value={form.photo} onChange={(photo) => set({ photo })} />
      {place && <PlaceSearch onPick={(hit) => set(fromHit(hit, form.name))} />}
      <Field label="Name" value={form.name} onChangeText={(name) => set({ name })} placeholder={place ? 'Such as Pokhara' : 'Such as Trekking'} />
      {place && (
        <>
          <Field label="City" value={form.city} onChangeText={(city) => set({ city })} />
          <Field label="Region" value={form.region} onChangeText={(region) => set({ region })} />
          <Field label="Country" value={form.country} onChangeText={(country) => set({ country })} />
          <MapField latitude={form.latitude} longitude={form.longitude} onChange={set} />
        </>
      )}
      <DocEditor label="Description" value={form.description} onChange={(description) => set({ description })} hint={place ? undefined : `${form.description.length} of ${MAX_CATEGORY_TEXT} characters, with formatting`} />
      {tooLong && <Notice tone="bad">The description is too long. Use fewer words or less formatting.</Notice>}
      {place && admin && <Toggle label="Can be used" text="Operators can choose it for their tours." value={form.isActive} onChange={(isActive) => set({ isActive })} />}
      {(!entry || again) && <Field label={entry ? 'Reason for the change' : 'Reason (optional)'} multiline value={reason} onChangeText={setReason} placeholder={entry ? 'What changed and why' : `Why this ${one} should be added`} />}
    </Screen>
  );
}

function PlaceSearch({ onPick }: { onPick: (hit: Library.PlaceHit) => void }) {
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const settled = useSettled(text.trim(), 400);
  const query = useQuery({ queryKey: ['places', settled], queryFn: ({ signal }) => Library.searchPlaces(settled, signal), enabled: settled.length > 1, retry: false });
  const hits = settled.length > 1 ? query.data ?? [] : [];
  return (
    <View style={{ gap: space.xs }}>
      <Select label="Find on the map" placeholder="Search a place" value={picked} valueLabel={picked ?? undefined} onSearch={setText} busy={query.isFetching} options={hits.map((h) => ({ value: h.label, label: h.label }))}
        hint="Fills in the fields below and the pin."
        onChange={(label) => {
          setPicked(label);
          const hit = hits.find((h) => h.label === label);
          if (hit) onPick(hit);
        }} />
      {query.isError && <Notice tone="warn">{query.error.message}</Notice>}
    </View>
  );
}

/** Approved entries of other people, to add to one's own list. */
function ExistingPicker({ kind }: { kind: Library.CatalogKind }) {
  const { titles, icon } = KINDS[kind];
  const theme = useTheme();
  const client = useQueryClient();
  const [text, setText] = useState('');
  const search = useSettled(text.trim());
  const [chosen, setChosen] = useState<string[]>([]);
  const add = useMutation({
    mutationFn: (choice: Parameters<typeof Library.addToMyCatalog>[1]) => Library.addToMyCatalog(kind, choice),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: WORK });
      router.back();
    },
  });
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <PagedList
        queryKey={[...KEY, kind, 'available', search]}
        load={(page, signal) => Library.getAvailable(kind, search, page, signal)}
        gap={0}
        header={(total) => (
          <View style={{ gap: space.m, paddingBottom: space.s }}>
            <SearchField value={text} onChange={setText} placeholder={`Search ${titles.toLowerCase()}`} />
            {!!total && total > 1 && <Button kind="soft" title={search ? `Add all ${total} found` : `Add all ${total}`} busy={add.isPending} onPress={() => add.mutate({ all: true, search })} />}
          </View>
        )}
        empty={<Empty icon={icon} title={search ? 'Nothing found' : 'You have them all'} text={search ? 'Try another word, or suggest a new one.' : 'Every approved one is already in your list.'} />}
        render={(e) => {
          const on = chosen.includes(e.id);
          return (
            <ListRow title={e.name} image={e.photo} text={placeOf(e) || toPlainText(e.description)} onPress={() => setChosen(on ? chosen.filter((x) => x !== e.id) : [...chosen, e.id])}
              end={<Tick on={on} />} />
          );
        }}
      />
      {(chosen.length > 0 || add.isError) && (
        <View style={{ padding: space.l, gap: space.s, backgroundColor: theme.surface, borderTopWidth: 1, borderColor: theme.line }}>
          {add.isError && <Notice tone="bad">{add.error.message}</Notice>}
          {chosen.length > 0 && <View style={styles.row}><Button grow title={`Add ${chosen.length} to my list`} busy={add.isPending} onPress={() => add.mutate({ ids: chosen })} /><Button kind="plain" title="Clear" onPress={() => setChosen([])} /></View>}
        </View>
      )}
    </View>
  );
}

/** The screens of one kind, for its routes. */
export function catalogScreens(kind: Library.CatalogKind) {
  const { path, titles, one } = KINDS[kind];
  return {
    List: workScreen(path, titles, () => <CatalogList kind={kind} />),
    Detail: workScreen(path, one.charAt(0).toUpperCase() + one.slice(1), () => <CatalogDetail kind={kind} />),
    Editor: workScreen(path, `New ${one}`, () => <CatalogEditor kind={kind} />),
    Existing: workScreen(path, `Add existing ${titles.toLowerCase()}`, () => <ExistingPicker kind={kind} />),
  };
}
