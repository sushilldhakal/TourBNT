import { Images, LayoutGrid, List } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { deleteMedia, type Media, type MediaKind } from '@/api/work/gallery';
import { Filters } from '@/components/form';
import { Text } from '@/components/Text';
import { Button, Chip, Empty, Footer, styles } from '@/components/ui';
import { HeaderAdd, useAct, workScreen } from '@/components/work';
import { ACCEPTED_HINT, KINDS } from '@/features/gallery/logic';
import { MediaList, useMedia } from '@/features/gallery/MediaList';
import { MediaViewer } from '@/features/gallery/MediaViewer';
import { pickMedia, UploadSheet } from '@/features/gallery/UploadSheet';
import { tell } from '@/lib/dialog';
import { plural } from '@/lib/format';
import type { LocalFile } from '@/lib/upload';
import { space } from '@/theme';

function Gallery() {
  const act = useAct(['me', 'work', 'gallery']);
  const [kind, setKind] = useState<MediaKind>('image');
  const [rows, setRows] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Media[] | null>(null);
  const [files, setFiles] = useState<LocalFile[]>([]);
  const [busy, setBusy] = useState(false);
  const names = KINDS.find((k) => k.value === kind)!;
  const add = () => pickMedia(kind).then(setFiles, (e: Error) => tell("Your files didn't open", e.message));
  const toggle = (item: Media) => setChosen((now) => (now?.some((m) => m.id === item.id) ? now.filter((m) => m.id !== item.id) : [...(now ?? []), item]));
  const what = plural(chosen?.length ?? 0, names.one, names.many);
  const { query, items } = useMedia(kind);
  const go = (id: string) => {
    setOpen(id);
    if (items.findIndex((m) => m.id === id) > items.length - 4 && query.hasNextPage && !query.isFetching) void query.fetchNextPage();
  };
  return (
    <>
      <HeaderAdd label={`Upload ${names.many}`} onPress={add} />
      <MediaList
        kind={kind}
        rows={kind !== 'image' || rows}
        chosen={chosen?.map((m) => m.id)}
        onPress={(item) => (chosen ? toggle(item) : setOpen(item.id))}
        onLongPress={toggle}
        header={(total, all) => (
          <View style={{ gap: space.m }}>
            <Filters value={kind} onChange={(k) => { setKind(k); setChosen(null); }} options={KINDS} />
            <View style={styles.row}>
              <Text kind="small" color="muted" style={{ flex: 1 }}>{chosen ? `${chosen.length} chosen` : total === undefined ? '' : plural(total, names.one, names.many)}</Text>
              {chosen && chosen.length < all.length && <Chip label="Choose all" onPress={() => setChosen(all)} />}
              {!chosen && kind === 'image' && <Chip icon={rows ? LayoutGrid : List} label={rows ? 'Tiles' : 'List'} onPress={() => setRows(!rows)} />}
              {all.length > 0 && <Chip label={chosen ? 'Done' : 'Select'} onPress={() => setChosen(chosen ? null : [])} />}
            </View>
          </View>
        )}
        empty={<Empty icon={Images} title={`No ${names.many} yet`} text={ACCEPTED_HINT[kind]} action={`Upload ${names.many}`} onAction={add} />}
      />
      {!!chosen?.length && (
        <Footer>
          <Button
            kind="danger"
            title={`Delete ${what}`}
            busy={busy}
            onPress={async () => {
              setBusy(true);
              if (await act(() => deleteMedia(chosen), { title: `Delete ${what}?`, text: "Pages that use them will show a gap. This can't be undone.", action: 'Delete' })) setChosen(null);
              setBusy(false);
            }}
          />
        </Footer>
      )}
      <MediaViewer items={items} id={open} onGo={go} onClose={() => setOpen(null)} />
      <UploadSheet kind={kind} files={files} onDone={() => setFiles([])} />
    </>
  );
}

export default workScreen('/work/gallery', 'Gallery', Gallery);
