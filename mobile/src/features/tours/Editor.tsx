import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, usePreventRemove } from 'expo-router';
import { CalendarDays, CircleQuestionMark, FileText, Image, Lightbulb, ListChecks, type LucideIcon, Route, Sparkles, Tag, TextInitial, Truck } from 'lucide-react-native';
import { type ComponentType, useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { createTour, deleteTour, getCategoryChoices, getDestinationChoices, getDestinationName, getEditorTour, updateTour } from '@/api/work/tours';
import { ListRow } from '@/components/ListRow';
import { QueryView } from '@/components/QueryView';
import { Button, Card, Notice, Screen, styles } from '@/components/ui';
import { More } from '@/components/work';
import { confirm, tell } from '@/lib/dialog';
import { useSession } from '@/store/session';
import { Basics, Included, Texts } from './Basics';
import { Dates } from './Dates';
import { Days } from './Days';
import { Facts, Faqs } from './FactsFaqs';
import { Media } from './Media';
import { Presets } from './Presets';
import { Pricing } from './Pricing';
import { Requests } from './Requests';
import { KEY, type PartProps, type SetForm } from './shared';
import { changedParts, emptyTour, formToFields, type PartName, partLine, problems, takeSuppliers, type TourForm, tourToForm } from './tourForm';

type Part = ComponentType<PartProps & { sub?: string; close: () => void }>;
const PARTS: { name: Exclude<PartName, 'suppliers'>; title: string; icon: LucideIcon; Part: Part }[] = [
  { name: 'basics', title: 'Basics', icon: FileText, Part: Basics },
  { name: 'texts', title: 'Summary and description', icon: TextInitial, Part: Texts },
  { name: 'media', title: 'Photos and PDF', icon: Image, Part: Media },
  { name: 'pricing', title: 'Prices and payment', icon: Tag, Part: Pricing },
  { name: 'dates', title: 'Dates', icon: CalendarDays, Part: Dates },
  { name: 'itinerary', title: 'Itinerary and suppliers', icon: Route, Part: Days },
  { name: 'included', title: 'Included and not included', icon: ListChecks, Part: Included },
  { name: 'facts', title: 'Facts', icon: Lightbulb, Part: Facts },
  { name: 'faqs', title: 'Questions and answers', icon: CircleQuestionMark, Part: Faqs },
];

/** `path` is the open part and what is open in it: ['itinerary', dayId]. Empty is the overview. */
export function TourEditor({ tourId, loaded, start = [] }: { tourId?: string; loaded: TourForm; start?: string[] }) {
  const { user } = useSession();
  const client = useQueryClient();
  const [form, setForm] = useState(loaded);
  const [saved, setSaved] = useState(loaded);
  const [path, setPath] = useState(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [leaveTo, setLeaveTo] = useState<string | null>(null);

  const admin = user?.roles === 'admin';
  const userId = user!.id;
  const set = useCallback<SetForm>((key, next) => setForm((now) => ({ ...now, [key]: typeof next === 'function' ? next(now[key]) : next })), []);
  const changed = changedParts(form, saved);
  const dirty = changed.length > 0;
  const missing = problems(form).filter((p) => !tourId || changed.some((key) => key === 'title' && p.part === 'basics'));

  const up = () => setPath((now) => now.slice(0, -1));
  usePreventRemove(!leaveTo && (path.length > 0 || dirty), async ({ repeat }) => {
    if (path.length) up();
    else if (await confirm('Leave without saving?', 'Your changes to this tour are lost.', 'Leave')) repeat();
  });
  useEffect(() => {
    if (leaveTo) router.replace(leaveTo as '/work/tours');
  }, [leaveTo]);

  const place = useQuery({
    queryKey: [...KEY, 'choices', 'place', form.destination],
    // An admin's list has every destination, also ones that aren't public yet.
    queryFn: async () => (await getDestinationName(form.destination).catch(async () => (await getDestinationChoices(admin)).find((p) => p.id === form.destination))) ?? null,
    enabled: !!form.destination,
  });
  const categories = useQuery({ queryKey: [...KEY, 'choices', 'categories', admin ? 'all' : 'own'], queryFn: () => getCategoryChoices(admin) });

  const refresh = () => {
    // The editor keeps its own copy; loading it again would only cost time.
    void client.invalidateQueries({ predicate: ({ queryKey: k }) => (k[0] === 'me' && k[1] === 'work' && k[3] !== 'edit') || k[0] === 'tours' || (k[0] === 'tour' && k[1] === tourId) });
  };
  const save = async () => {
    setTried(true);
    setError(null);
    if (missing.length) return setPath([]);
    setBusy(true);
    try {
      if (tourId) {
        await updateTour(tourId, formToFields(form, saved));
        setSaved(form);
        refresh();
      } else {
        const id = await createTour(formToFields(form, null));
        refresh();
        setLeaveTo(`/work/tours/edit/${id}`);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!(await confirm(`Delete “${saved.title}”?`, "This can't be undone.", 'Delete'))) return;
    try {
      await deleteTour(tourId!);
      refresh();
      setLeaveTo('/work/tours');
    } catch (e) {
      tell("The tour wasn't deleted", (e as Error).message);
    }
  };
  const onReplaced = async () => {
    const now = tourToForm(await getEditorTour(tourId!)).itinerary;
    setForm((f) => ({ ...f, itinerary: takeSuppliers(f.itinerary, saved.itinerary, now) }));
    setSaved((s) => ({ ...s, itinerary: takeSuppliers(s.itinerary, s.itinerary, now) }));
  };

  const [part, sub] = path;
  const current = PARTS.find((p) => p.name === part);
  const title = part === 'presets' ? 'Fill from a preset' : part === 'suppliers' ? 'Supplier requests' : current?.title;
  const inside = !sub ? null : part === 'itinerary' ? form.itinerary.find((d) => d.id === sub)?.day || 'Day' : part === 'dates' ? 'Departure' : 'Price option';
  const props: PartProps = { form, set, tourId, userId, admin, open: (id) => setPath([part, id]) };
  const saveTitle = tourId ? 'Save changes' : 'Create tour';

  return (
    <>
      <Stack.Screen options={{ title: inside || title || (tourId ? saved.title || 'Edit tour' : 'New tour') }} />
      <Screen
        key={path.join('/')}
        footer={(
          <>
            {!!error && <Notice tone="bad">{error}</Notice>}
            {path.length ? (
              <View style={styles.row}>
                <Button grow kind="soft" title="Done" onPress={up} />
                {!!tourId && <Button grow title={dirty ? 'Save' : 'Saved'} disabled={!dirty} busy={busy} onPress={save} />}
              </View>
            ) : <Button title={tourId && !dirty ? 'Everything is saved' : saveTitle} disabled={!!tourId && !dirty} busy={busy} onPress={save} />}
          </>
        )}
      >
        {current ? <current.Part {...props} sub={sub} close={up} />
          : part === 'presets' ? <Presets set={set} userId={userId} categoryName={(id) => categories.data?.find((c) => c.id === id)?.name ?? id} />
          : part === 'suppliers' ? <Requests tourId={tourId!} destinationId={form.destination} unsaved={changed.includes('itinerary') || changed.includes('dates')} onReplaced={onReplaced} />
          : (
            <>
              {tried && missing.map((p) => <Notice key={p.part} tone="bad">{p.text}</Notice>)}
              {!tourId && <Card style={{ paddingVertical: 0 }}><ListRow plain icon={Sparkles} title="Start from a preset" text="Fill in prices, dates, days or texts you saved before" onPress={() => setPath(['presets'])} /></Card>}
              <Card style={{ paddingVertical: 4 }}>
                {PARTS.map((p) => (
                  <ListRow key={p.name} icon={p.icon} title={p.title} danger={tried && missing.some((m) => m.part === p.name)} text={partLine(p.name, form, place.data?.name)} onPress={() => setPath([p.name])} />
                ))}
                {!!tourId && <ListRow plain icon={Truck} title="Supplier requests" text="Who was asked, who confirmed, who applied" onPress={() => setPath(['suppliers'])} />}
              </Card>
              {!!tourId && (
                <View style={[styles.row, { justifyContent: 'space-between' }]}>
                  <Button kind="plain" icon={Sparkles} title="Fill from a preset" onPress={() => setPath(['presets'])} />
                  <More title={saved.title} actions={[{ title: 'View as a traveller', onPress: () => router.push(`/tour/${tourId}`) }, { title: 'Delete tour', danger: true, onPress: remove }]} />
                </View>
              )}
            </>
          )}
      </Screen>
    </>
  );
}

export const NewTour = () => <TourEditor loaded={START} />;
const START = emptyTour();

export function EditTour({ id, dayIndex }: { id: string; dayIndex?: number }) {
  // Always the tour as it is now: a form filled from an older copy would write that copy back. Not kept on the phone.
  const query = useQuery({ queryKey: [...KEY, 'edit', id], queryFn: async () => tourToForm(await getEditorTour(id)), staleTime: Infinity, gcTime: 0, refetchOnMount: 'always', refetchOnWindowFocus: false, refetchOnReconnect: false });
  const fresh = query.isFetchedAfterMount || query.isError ? query : { ...query, data: undefined };
  return (
    <QueryView query={fresh as typeof query}>
      {(form) => {
        const day = dayIndex === undefined ? undefined : form.itinerary[dayIndex];
        return <TourEditor key={id} tourId={id} loaded={form} start={day ? ['itinerary', day.id] : []} />;
      }}
    </QueryView>
  );
}
