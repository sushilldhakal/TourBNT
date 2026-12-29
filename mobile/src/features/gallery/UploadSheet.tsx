import { useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { type MediaKind, uploadMedia } from '@/api/work/gallery';
import { Sheet } from '@/components/Sheet';
import { Text } from '@/components/Text';
import { Button, Field, Notice } from '@/components/ui';
import { plural } from '@/lib/format';
import { type LocalFile, pickFiles, pickPhotos } from '@/lib/upload';
import { ACCEPTED, ACCEPTED_HINT, KINDS } from './logic';

async function pickVideos(): Promise<LocalFile[]> {
  // iPhones film .mov; exporting turns it into the .mp4 the site can play.
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], allowsMultipleSelection: true, videoExportPreset: ImagePicker.VideoExportPreset.H264_1280x720 });
  return result.canceled ? [] : result.assets.map((a, i) => ({ uri: a.uri, name: a.fileName?.replace(/\.mov$/i, '.mp4') ?? `video-${i + 1}.mp4`, type: a.mimeType ?? 'video/mp4', file: a.file }));
}
export const pickMedia = (kind: MediaKind) =>
  kind === 'image' ? pickPhotos({ many: true }) : kind === 'video' ? pickVideos() : pickFiles({ many: true, types: ACCEPTED.pdf });

/** Asks for a name before the chosen files go up, one by one so that one bad file doesn't stop the rest. */
export function UploadSheet({ kind, files, onDone }: { kind: MediaKind; files: LocalFile[]; onDone: () => void }) {
  const client = useQueryClient();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [left, setLeft] = useState<LocalFile[] | null>(null);
  const [busy, setBusy] = useState(0);
  const [failed, setFailed] = useState<string[]>([]);
  const names = KINDS.find((k) => k.value === kind)!;
  const all = left ?? files;
  const wrong = all.filter((f) => !ACCEPTED[kind].includes(f.type));
  const good = all.filter((f) => !wrong.includes(f));

  const close = () => {
    if (busy) return;
    setTitle('');
    setDescription('');
    setLeft(null);
    setFailed([]);
    onDone();
  };
  const upload = async () => {
    const errors: string[] = [];
    const again: LocalFile[] = [];
    setFailed([]);
    for (const [i, file] of good.entries()) {
      setBusy(i + 1);
      try {
        await uploadMedia(kind, file, title.trim(), description.trim());
      } catch (e) {
        errors.push(`${file.name}: ${(e as Error).message}`);
        again.push(file);
      }
    }
    setBusy(0);
    await client.invalidateQueries({ queryKey: ['me', 'work', 'gallery'] });
    if (!errors.length) return close();
    setFailed(errors);
    setLeft(again);
  };
  return (
    <Sheet
      open={files.length > 0}
      onClose={close}
      title={`Upload ${plural(good.length, names.one, names.many)}`}
      footer={<><Button title={busy ? `Uploading ${busy} of ${good.length}` : failed.length ? 'Try again' : 'Upload'} busy={busy > 0} disabled={!good.length} onPress={() => void upload()} />{busy > 0 && <Text center kind="small" color="muted">Uploading {busy} of {good.length}. Keep this open.</Text>}</>}
    >
      <Text kind="small" color="muted">{good.map((f) => f.name).join(', ')}</Text>
      {wrong.length > 0 && <Notice tone="warn">Left out: {wrong.map((f) => f.name).join(', ')}. {ACCEPTED_HINT[kind]}</Notice>}
      {failed.length > 0 && <Notice tone="bad">{failed.join('\n')}</Notice>}
      <Field label={files.length > 1 ? 'Title for all of them' : 'Title'} value={title} onChangeText={setTitle} hint="You can leave this empty and add it later." />
      <Field label="Description" value={description} onChangeText={setDescription} multiline />
    </Sheet>
  );
}
