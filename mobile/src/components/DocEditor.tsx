import { Image } from 'expo-image';
import { ArrowDown, ArrowUp, Bold, Heading1, Heading2, Heading3, ImagePlus, Italic, Link, List, ListOrdered, type LucideIcon, Pilcrow, Quote, Sparkles, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from 'react-native';
import { type BlockKind, closeDoc, type EditBlock, hasExtraFormatting, newBlock, openDoc, openLines, typed } from '@/lib/docEdit';
import { pickPhotos, uploadToGallery } from '@/lib/upload';
import { font, radius, space, TOUCH, useTheme } from '@/theme';
import { Sheet } from './Sheet';
import { Text } from './Text';
import { WritingHelp } from './WritingHelp';
import { Button, Field, Notice } from './ui';

const KINDS: [BlockKind, string, LucideIcon][] = [
  ['text', 'Text', Pilcrow], ['h1', 'Large heading', Heading1], ['h2', 'Heading', Heading2], ['h3', 'Small heading', Heading3],
  ['bullet', 'List', List], ['number', 'Numbered list', ListOrdered], ['quote', 'Quote', Quote],
];
const SIZE: Partial<Record<BlockKind, number>> = { h1: 24, h2: 20, h3: 18 };

interface Props {
  label: string;
  /** The stored text. Read once; give the editor a `key` to load another. */
  value: unknown;
  /** The new text to store, as a JSON string. */
  onChange: (value: string) => void;
  hint?: string;
  placeholder?: string;
}

/** Long text with headings, lists, links and pictures; the same documents as the website's editor. */
export function DocEditor({ label, value, onChange, hint, placeholder = 'Write here' }: Props) {
  const theme = useTheme();
  const [blocks, setBlocks] = useState<EditBlock[]>(() => {
    const read = openDoc(value);
    return read.length ? read : [newBlock()];
  });
  const [active, setActive] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [link, setLink] = useState<{ words: string; href: string } | null>(null);
  const [helping, setHelping] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const [focus, setFocus] = useState<string | null>(null);

  const change = (next: EditBlock[]) => {
    const kept = next.length ? next : [newBlock()];
    setBlocks(kept);
    onChange(JSON.stringify(closeDoc(kept)));
  };
  const at = blocks.findIndex((b) => b.id === active);
  const current = at >= 0 ? blocks[at] : undefined;
  const writable = current && current.kind !== 'image' && current.kind !== 'fixed';

  const replace = (index: number, next: EditBlock[]) => {
    change([...blocks.slice(0, index), ...next, ...blocks.slice(index + 1)]);
    if (next.length > 1) setFresh(next[next.length - 1].id);
  };
  const wrap = (mark: string) => {
    if (!current || !writable) return;
    const { start, end } = selection;
    const s = Math.min(start, current.text.length);
    const e = Math.min(end, current.text.length);
    if (s === e) return setError('Select some words first, then press bold or italic.');
    setError(null);
    replace(at, [{ ...current, text: current.text.slice(0, s) + mark + current.text.slice(s, e) + mark + current.text.slice(e) }]);
  };
  const move = (by: number) => {
    const to = at + by;
    if (!current || to < 0 || to >= blocks.length) return;
    const next = [...blocks];
    [next[at], next[to]] = [next[to], next[at]];
    change(next);
  };
  const remove = (index: number) => {
    const before = blocks[index - 1];
    change(blocks.filter((_, i) => i !== index));
    setActive(before?.id ?? null);
    setFocus(before?.id ?? null);
  };
  const addPhotos = async () => {
    setError(null);
    try {
      const files = await pickPhotos({ many: true });
      if (!files.length) return;
      setBusy(true);
      const urls = await uploadToGallery(files);
      const index = at >= 0 ? at : blocks.length - 1;
      setBlocks((now) => {
        const next = [...now.slice(0, index + 1), ...urls.map((u) => newBlock('image', u)), ...now.slice(index + 1)];
        if (next[next.length - 1].kind === 'image') next.push(newBlock());
        onChange(JSON.stringify(closeDoc(next)));
        return next;
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const tool = (name: string, Icon: LucideIcon, press: () => void, on = false, off = false) => (
    <Pressable
      key={name}
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityState={{ selected: on, disabled: off }}
      disabled={off}
      onPress={press}
      style={{ width: TOUCH, height: TOUCH, borderRadius: radius.s, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? theme.primarySoft : 'transparent', opacity: off ? 0.3 : 1 }}
    >
      <Icon size={20} color={on ? theme.primary : theme.ink} />
    </Pressable>
  );

  const numbers = blocks.reduce<number[]>((list, b, i) => [...list, b.kind === 'number' ? (list[i - 1] ?? 0) + 1 : 0], []);
  return (
    <View style={{ gap: space.xs }}>
      <Text kind="label">{label}</Text>
      <View style={{ borderWidth: 1.5, borderColor: active ? theme.primary : theme.line, borderRadius: radius.m, backgroundColor: theme.surface, overflow: 'hidden' }}>
        <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} style={{ borderBottomWidth: 1, borderColor: theme.line, backgroundColor: theme.sunken }}>
          {tool('Bold', Bold, () => wrap('**'), false, !writable)}
          {tool('Italic', Italic, () => wrap('*'), false, !writable)}
          {tool('Link', Link, () => setLink({ words: writable ? current.text.slice(selection.start, selection.end) : '', href: 'https://' }), false, !writable)}
          {KINDS.map(([kind, name, Icon]) => tool(name, Icon, () => current && writable && replace(at, [{ ...current, kind }]), current?.kind === kind, !writable))}
          {busy ? <ActivityIndicator color={theme.primary} style={{ width: TOUCH }} /> : tool('Add photos', ImagePlus, addPhotos)}
          {tool('Writing help', Sparkles, () => setHelping(true), false, !writable)}
          {tool('Move up', ArrowUp, () => move(-1), false, at <= 0)}
          {tool('Move down', ArrowDown, () => move(1), false, at < 0 || at === blocks.length - 1)}
          {tool('Remove this part', Trash2, () => remove(at), false, at < 0)}
        </ScrollView>
        <View style={{ padding: space.s, gap: 2, minHeight: 130 }}>
          {blocks.map((block, i) => {
            const on = block.id === active;
            if (block.kind === 'image' || block.kind === 'fixed') {
              return (
                <Pressable key={block.id} accessibilityRole="button" accessibilityLabel={block.kind === 'image' ? 'Picture' : 'Part from the website'} onPress={() => setActive(block.id)} style={{ borderRadius: radius.s, borderWidth: 2, borderColor: on ? theme.primary : 'transparent', overflow: 'hidden' }}>
                  {block.kind === 'image'
                    ? <Image source={block.text} contentFit="cover" style={{ width: '100%', aspectRatio: 1.7, backgroundColor: theme.sunken }} />
                    : <Text kind="small" color="muted" style={{ padding: space.m, backgroundColor: theme.sunken }}>This part ({(block.was?.node.type ?? 'content').replace(/([A-Z])/g, ' $1').toLowerCase()}) can only be changed on the website. It stays as it is.</Text>}
                </Pressable>
              );
            }
            return (
              <View key={block.id} style={{ flexDirection: 'row', borderLeftWidth: block.kind === 'quote' ? 3 : 0, borderColor: theme.primary }}>
                {(block.kind === 'bullet' || block.kind === 'number') && <Text color="primary" style={{ paddingTop: 7, paddingLeft: space.s, minWidth: 22 }}>{block.kind === 'number' ? `${numbers[i]}.` : '•'}</Text>}
                <TextInput
                  ref={(input) => {
                    if (input && block.id === focus) {
                      input.focus();
                      setFocus(null);
                    }
                  }}
                  accessibilityLabel={`${label}, part ${i + 1}`}
                  multiline
                  scrollEnabled={false}
                  autoFocus={block.id === fresh}
                  value={block.text}
                  placeholder={blocks.length === 1 ? placeholder : undefined}
                  placeholderTextColor={theme.muted}
                  onFocus={() => setActive(block.id)}
                  onSelectionChange={(e) => {
                    setSelection(e.nativeEvent.selection);
                  }}
                  onChangeText={(text) => replace(i, typed(block, text))}
                  onKeyPress={(e) => {
                    if (e.nativeEvent.key === 'Backspace' && !block.text && blocks.length > 1) remove(i);
                  }}
                  style={{ flex: 1, minWidth: 0, padding: space.s, paddingVertical: 6, color: theme.ink, fontFamily: SIZE[block.kind] ? font.bold : font.regular, fontSize: SIZE[block.kind] ?? 16, outlineWidth: 0, textAlignVertical: 'top', ...({ fieldSizing: 'content' } as object) }}
                />
              </View>
            );
          })}
        </View>
      </View>
      {error && <Notice tone="warn">{error}</Notice>}
      {current && hasExtraFormatting(current) && <Text kind="small" color="muted">This part has colours or other formatting from the website. Changing its words here removes that formatting.</Text>}
      {!!hint && <Text kind="small" color="muted">{hint}</Text>}
      {helping && current && (
        <WritingHelp
          text={current.text}
          onClose={() => setHelping(false)}
          onReplace={(text) => {
            replace(at, openLines(text, current));
            setHelping(false);
          }}
          onAdd={(text) => {
            replace(at, [current, ...openLines(text)]);
            setHelping(false);
          }}
        />
      )}
      <Sheet
        open={!!link}
        onClose={() => setLink(null)}
        title="Add a link"
        footer={
          <Button
            title="Add link"
            disabled={!link?.words.trim() || !/^(https?:\/\/[^\s)]+\.[^\s)]+|mailto:[^\s)]+|tel:[^\s)]+)$/i.test(link.href.trim())}
            onPress={() => {
              if (!link || !current) return;
              const { start, end } = selection;
              replace(at, [{ ...current, text: `${current.text.slice(0, start)}[${link.words.trim()}](${link.href.trim()})${current.text.slice(end)}` }]);
              setLink(null);
            }}
          />
        }
      >
        <Field label="Words" value={link?.words ?? ''} onChangeText={(words) => setLink((l) => l && { ...l, words })} />
        <Field label="Address" value={link?.href ?? ''} onChangeText={(href) => setLink((l) => l && { ...l, href })} keyboardType="url" autoCapitalize="none" autoCorrect={false} />
      </Sheet>
    </View>
  );
}
