import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { FileText, Images, ImagePlus } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, Modal, Pressable, View } from 'react-native';
import { getPdfChoices } from '@/api/work/tours';
import { PhotoField, Select } from '@/components/form';
import { Text } from '@/components/Text';
import { Button, Card, Notice, SectionTitle, styles } from '@/components/ui';
import { GalleryPicker } from '@/features/gallery';
import { pickFiles, pickPhotos, uploadToGallery } from '@/lib/upload';
import { radius, space, useTheme } from '@/theme';
import { KEY, OrderTools, type PartProps } from './shared';

export function Media({ form, set }: PartProps) {
  const theme = useTheme();
  const [picking, setPicking] = useState<'cover' | 'gallery' | null>(null);
  const [busy, setBusy] = useState<'photos' | 'pdf' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  const pdfs = useQuery({ queryKey: [...KEY, 'choices', 'pdfs'], queryFn: getPdfChoices });
  const add = (urls: string[]) => set('gallery', (now) => [...now, ...urls.map((image) => ({ image }))]);

  const upload = async (what: 'photos' | 'pdf') => {
    setError(null);
    try {
      const files = await (what === 'photos' ? pickPhotos({ many: true }) : pickFiles({ types: ['application/pdf'] }));
      if (!files.length) return;
      setBusy(what);
      const urls = await uploadToGallery(files, what === 'photos' ? 'imageList' : 'pdf');
      if (what === 'photos') add(urls);
      else if (urls[0]) {
        set('file', urls[0]);
        void pdfs.refetch();
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <>
      <PhotoField label="Cover photo" value={form.coverImage} onChange={(url) => set('coverImage', url ?? '')} hint="Shown in lists and at the top of the tour.">
        <Button kind="plain" icon={Images} title="From gallery" onPress={() => setPicking('cover')} />
      </PhotoField>

      <SectionTitle title={`More photos${form.gallery.length ? ` (${form.gallery.length})` : ''}`} />
      {form.gallery.map((photo, i) => (
        <View key={`${photo.image}-${i}`} style={[styles.row, { gap: space.s }]}>
          <Pressable accessibilityRole="imagebutton" accessibilityLabel={`Photo ${i + 1}${photo.caption ? `: ${photo.caption}` : ''}`} onPress={() => setShown(photo.image)} style={{ flex: 1 }}>
            <Image source={photo.image} contentFit="cover" style={{ width: '100%', maxWidth: 180, aspectRatio: 1.7, borderRadius: radius.s, backgroundColor: theme.sunken }} />
          </Pressable>
          <OrderTools list={form.gallery} index={i} name={`photo ${i + 1}`} onChange={(list) => set('gallery', list)} ask="It stays in your gallery." />
        </View>
      ))}
      {!form.gallery.length && <Text color="muted">No more photos yet. Six or more help people decide.</Text>}
      <View style={[styles.row, { flexWrap: 'wrap' }]}>
        <Button kind="soft" icon={ImagePlus} title="Add photos" busy={busy === 'photos'} onPress={() => upload('photos')} />
        <Button kind="plain" icon={Images} title="From gallery" onPress={() => setPicking('gallery')} />
      </View>
      {!!error && <Notice tone="bad">{error}</Notice>}

      <SectionTitle title="PDF for travellers" />
      <Card>
        <Select
          label="PDF"
          options={(pdfs.data ?? []).map((p) => ({ value: p.url, label: p.name }))}
          value={form.file}
          valueLabel={decodeURIComponent(form.file.split('/').pop() ?? '')}
          onChange={(v) => set('file', v)}
          placeholder="Choose from your gallery"
          busy={pdfs.isPending}
          hint="A brochure or packing list people can download."
        />
        <View style={[styles.row, { flexWrap: 'wrap' }]}>
          <Button kind="soft" icon={FileText} title="Upload a PDF" busy={busy === 'pdf'} onPress={() => upload('pdf')} />
          {!!form.file && <Button kind="plain" title="Open" onPress={() => Linking.openURL(form.file)} />}
          {!!form.file && <Button kind="plain" title="Remove" onPress={() => set('file', '')} />}
        </View>
      </Card>

      <GalleryPicker many={picking === 'gallery'} open={!!picking} onClose={() => setPicking(null)} onPick={(urls) => (picking === 'gallery' ? add(urls) : set('coverImage', urls[0]))} />
      <Modal visible={!!shown} transparent animationType="fade" onRequestClose={() => setShown(null)}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close photo" onPress={() => setShown(null)} style={{ flex: 1, backgroundColor: '#000000F0', justifyContent: 'center' }}>
          <Image source={shown} contentFit="contain" style={{ width: '100%', height: '80%' }} />
        </Pressable>
      </Modal>
    </>
  );
}
