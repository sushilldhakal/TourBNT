import { Image } from 'expo-image';
import { ChevronLeft, ChevronRight, ExternalLink, FileText, Film, type LucideIcon, Pencil, Share2, Trash2, X } from 'lucide-react-native';
import { type ComponentRef, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Share, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { deleteMedia, type Media, updateMedia } from '@/api/work/gallery';
import { Text } from '@/components/Text';
import { Button, Card, Field, MAX_WIDTH, Notice, styles } from '@/components/ui';
import { Lines, useAct } from '@/components/work';
import { openLink } from '@/features/users/ContactLinks';
import { moment, words } from '@/lib/format';
import { radius, space, TOUCH, useTheme } from '@/theme';
import { fileSize, KINDS, mediaName, mediaUrl } from './logic';
import { TagsField } from './TagsField';

const ZOOM = 2.5;

function IconButton({ label, icon: Icon, color, disabled, onPress }: { label: string; icon: LucideIcon; color: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={{ width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.3 : 1 }}>
      <Icon size={24} color={color} />
    </Pressable>
  );
}

/** The whole picture, black around it. A tap makes it larger, then it can be dragged. */
function FullPicture({ url, name, onClose }: { url: string; name: string; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [large, setLarge] = useState(false);
  const across = useRef<ComponentRef<typeof ScrollView>>(null);
  const down = useRef<ComponentRef<typeof ScrollView>>(null);
  const scale = large ? ZOOM : 1;
  return (
    <View style={{ flex: 1, backgroundColor: '#000000' }}>
      <ScrollView ref={across} horizontal scrollEnabled={large} onContentSizeChange={() => across.current?.scrollTo({ x: (width * (scale - 1)) / 2, animated: false })}>
        <ScrollView ref={down} style={{ height }} scrollEnabled={large} onContentSizeChange={() => down.current?.scrollTo({ y: (height * (scale - 1)) / 2, animated: false })}>
          <Pressable accessibilityRole="button" accessibilityLabel={large ? 'Show the whole picture' : 'Zoom in'} onPress={() => setLarge(!large)}>
            <Image source={url} accessibilityLabel={name} contentFit="contain" style={{ width: width * scale, height: height * scale }} />
          </Pressable>
        </ScrollView>
      </ScrollView>
      <View style={{ position: 'absolute', top: insets.top + space.s, right: space.s, borderRadius: TOUCH / 2, backgroundColor: '#00000099' }}>
        <IconButton label="Back to the details" icon={X} color="#FFFFFF" onPress={onClose} />
      </View>
    </View>
  );
}

function EditForm({ item, onDone }: { item: Media; onDone: () => void }) {
  const act = useAct(['me', 'work', 'gallery']);
  const [title, setTitle] = useState(item.title ?? '');
  const [description, setDescription] = useState(item.description ?? '');
  const [tags, setTags] = useState(item.tags ?? []);
  const [busy, setBusy] = useState(false);
  return (
    <View style={{ gap: space.l }}>
      <Field label="Title" value={title} onChangeText={setTitle} />
      <Field label="Description" value={description} onChangeText={setDescription} multiline />
      <TagsField value={tags} onChange={setTags} />
      <View style={styles.row}>
        <Button grow kind="soft" title="Cancel" onPress={onDone} />
        <Button
          grow
          title="Save"
          busy={busy}
          onPress={async () => {
            setBusy(true);
            const ok = await act(() => updateMedia(item, { title: title.trim(), description: description.trim(), tags }));
            setBusy(false);
            if (ok) onDone();
          }}
        />
      </View>
    </View>
  );
}

/** One file with everything about it, and the way to the ones before and after. */
export function MediaViewer({ items, id, onGo, onClose }: { items: Media[]; id: string | null; onGo: (id: string) => void; onClose: () => void }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const act = useAct(['me', 'work', 'gallery']);
  const [full, setFull] = useState(false);
  const [editing, setEditing] = useState(false);
  const at = items.findIndex((m) => m.id === id);
  const item = items[at];
  const go = (by: number) => {
    setEditing(false);
    onGo(items[at + by].id);
  };
  const close = () => {
    setEditing(false);
    setFull(false);
    onClose();
  };
  const remove = async () => {
    const name = KINDS.find((k) => k.value === item.kind)!.one;
    if (await act(() => deleteMedia([item]), { title: `Delete this ${name}?`, text: `Pages that use it will show a gap. This can't be undone.`, action: 'Delete' })) close();
  };
  const Icon = item?.kind === 'video' ? Film : FileText;
  return (
    <Modal visible={!!item} animationType="slide" onRequestClose={full ? () => setFull(false) : close}>
      {item && (full ? <FullPicture url={mediaUrl(item)} name={mediaName(item)} onClose={() => setFull(false)} /> : (
        <KeyboardAvoidingView style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={{ flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: theme.line, backgroundColor: theme.surface }}>
            <IconButton label="Close" icon={X} color={theme.ink} onPress={close} />
            <Text center color="muted" style={{ flex: 1 }}>{at + 1} of {items.length}</Text>
            <IconButton label="Previous" icon={ChevronLeft} color={theme.ink} disabled={at === 0} onPress={() => go(-1)} />
            <IconButton label="Next" icon={ChevronRight} color={theme.ink} disabled={at === items.length - 1} onPress={() => go(1)} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', padding: space.l, gap: space.l, paddingBottom: insets.bottom + space.xxl }}>
            {item.kind === 'image' ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Show full screen" onPress={() => setFull(true)}>
                <Image source={mediaUrl(item)} contentFit="contain" style={{ width: '100%', aspectRatio: 1.3, borderRadius: radius.m, backgroundColor: theme.sunken }} />
              </Pressable>
            ) : (
              <View style={{ alignItems: 'center', gap: space.m, padding: space.xl, borderRadius: radius.m, backgroundColor: theme.sunken }}>
                <Icon size={44} color={theme.primary} />
                <Button icon={ExternalLink} title={item.kind === 'video' ? 'Play the video' : 'Open the PDF'} onPress={() => openLink(mediaUrl(item))} />
              </View>
            )}
            {editing ? <EditForm key={item.id} item={item} onDone={() => setEditing(false)} /> : (
              <>
                <View style={{ gap: space.xs }}>
                  <Text kind="heading">{mediaName(item)}</Text>
                  {!!item.description && <Text>{item.description}</Text>}
                  {!item.title && !item.description && <Notice>Add a title and tags, so you can find it again.</Notice>}
                </View>
                <View style={[styles.row, { flexWrap: 'wrap' }]}>
                  <Button kind="soft" icon={Pencil} title="Edit" onPress={() => setEditing(true)} />
                  <Button kind="soft" icon={Share2} title="Share" onPress={() => void Share.share({ message: mediaUrl(item) }).catch(() => {})} />
                  <Button kind="danger" icon={Trash2} title="Delete" onPress={() => void remove()} />
                </View>
                <Card>
                  <Lines rows={[
                    ['Tags', item.tags?.join(', ')],
                    ['File', item.originalFilename],
                    ['Format', item.format ? item.format.toUpperCase() : words(item.kind)],
                    ['Size', fileSize(item.bytes)],
                    ['Dimensions', item.width && item.height ? `${item.width} × ${item.height}` : null],
                    ['Pages', item.pages],
                    ['Uploaded', moment(item.uploadedAt)],
                    ['ID', item.publicId],
                    ['Link', mediaUrl(item)],
                  ]} />
                </Card>
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      ))}
    </Modal>
  );
}
