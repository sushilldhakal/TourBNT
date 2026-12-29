import { Image } from 'expo-image';
import { FileText, ImagePlus, Paperclip, X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/Text';
import { Button, Card, Notice, styles } from '@/components/ui';
import { type LocalFile, pickFiles, pickPhotos } from '@/lib/upload';
import { radius, space, TOUCH, useTheme } from '@/theme';
import { fileProblem, named, PAPER_TYPES } from './files';

const PHOTO_TYPES = ['image/jpeg', 'image/png'];

/** A certificate or ID: scans, PDFs or photos of the paper. */
export function PaperField({ label, hint, required, max, files, onChange }: { label: string; hint?: string; required?: boolean; max: number; files: LocalFile[]; onChange: (files: LocalFile[]) => void }) {
  const theme = useTheme();
  const [problem, setProblem] = useState<string | null>(null);
  const add = async (pick: () => Promise<LocalFile[]>) => {
    try {
      const picked = (await pick()).map(named);
      const wrong = picked.map((f) => fileProblem(f)).find(Boolean);
      const next = [...files, ...picked.filter((f) => !fileProblem(f))];
      setProblem(wrong ?? (next.length > max ? `Up to ${max} files each.` : null));
      onChange(next.slice(0, max));
    } catch (e) {
      setProblem((e as Error).message);
    }
  };
  return (
    <Card>
      <Text kind="strong">{label}{required ? ' (needed)' : ''}</Text>
      {!!hint && <Text kind="small" color="muted">{hint}</Text>}
      {files.map((f, i) => (
        <View key={`${f.uri}-${i}`} style={[styles.row, { backgroundColor: theme.sunken, borderRadius: radius.s, paddingLeft: space.m }]}>
          <FileText size={18} color={theme.muted} />
          <Text kind="small" numberOfLines={1} style={{ flex: 1 }}>{f.name}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${f.name}`} onPress={() => onChange(files.filter((_, j) => j !== i))} style={{ width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' }}>
            <X size={18} color={theme.muted} />
          </Pressable>
        </View>
      ))}
      {problem && <Notice tone="bad">{problem}</Notice>}
      <View style={[styles.row, { flexWrap: 'wrap' }]}>
        <Button kind="soft" icon={ImagePlus} title="Photo" onPress={() => void add(() => pickPhotos({ many: true }))} />
        <Button kind="soft" icon={Paperclip} title="File" onPress={() => void add(() => pickFiles({ many: true, types: PAPER_TYPES }))} />
      </View>
    </Card>
  );
}

/** A photo that is sent together with the form. `saved` is the one the business has now. */
export function PhotoPick({ label, saved, file, onChange, square, hint }: { label: string; saved?: string | null; file: LocalFile | null; onChange: (file: LocalFile | null) => void; square?: boolean; hint?: string }) {
  const theme = useTheme();
  const [problem, setProblem] = useState<string | null>(null);
  const shown = file?.uri ?? saved;
  const pick = async () => {
    try {
      const [photo] = (await pickPhotos()).map(named);
      if (!photo) return;
      const wrong = fileProblem(photo, PHOTO_TYPES);
      setProblem(wrong);
      if (!wrong) onChange(photo);
    } catch (e) {
      setProblem((e as Error).message);
    }
  };
  return (
    <View style={{ gap: space.s }}>
      <Text kind="label">{label}</Text>
      {!!shown && <Image source={shown} accessibilityLabel={label} contentFit="cover" style={[{ borderRadius: radius.m, backgroundColor: theme.sunken }, square ? { width: 96, height: 96 } : { width: '100%', aspectRatio: 1.9 }]} />}
      {problem && <Notice tone="bad">{problem}</Notice>}
      <View style={styles.row}>
        <Button kind="soft" icon={ImagePlus} title={shown ? 'Change photo' : 'Add a photo'} onPress={() => void pick()} />
        {file && <Button kind="plain" title="Undo" onPress={() => onChange(null)} />}
      </View>
      {!!hint && <Text kind="small" color="muted">{hint}</Text>}
    </View>
  );
}
