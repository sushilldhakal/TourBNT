import { X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/Text';
import { Button, Field, styles } from '@/components/ui';
import { radius, space, useTheme } from '@/theme';
import { addTags } from './logic';

/** Short words, each with its own cross to take it away. `value` is read once; give it a `key` to load others. */
export function TagsField({ label = 'Tags', value, onChange, hint = 'Several at once with commas between them.' }: { label?: string; value: string[]; onChange: (tags: string[]) => void; hint?: string }) {
  const theme = useTheme();
  const [text, setText] = useState('');
  // What is typed but not added yet already counts, or pressing Save right away would lose it.
  const [tags, setTags] = useState(value);
  const type = (typed: string) => {
    setText(typed);
    onChange(addTags(tags, typed));
  };
  const add = (typed: string) => {
    const next = addTags(tags, typed);
    setTags(next);
    setText('');
    onChange(next);
  };
  const remove = (tag: string) => {
    const next = tags.filter((t) => t !== tag);
    setTags(next);
    onChange(addTags(next, text));
  };
  return (
    <View style={{ gap: space.s }}>
      <View style={[styles.row, { alignItems: 'flex-end' }]}>
        <View style={{ flex: 1 }}>
          <Field
            label={label}
            value={text}
            onChangeText={(t) => (t.endsWith(',') ? add(t) : type(t))}
            onSubmitEditing={() => add(text)}
            submitBehavior="submit"
            returnKeyType="done"
            autoCapitalize="none"
            placeholder="Add a tag"
          />
        </View>
        <Button kind="soft" title="Add" disabled={!text.trim()} onPress={() => add(text)} />
      </View>
      {tags.length > 0 ? (
        <View style={[styles.row, { flexWrap: 'wrap' }]}>
          {tags.map((tag) => (
            <Pressable
              key={tag}
              accessibilityRole="button"
              accessibilityLabel={`Remove the tag ${tag}`}
              hitSlop={4}
              onPress={() => remove(tag)}
              style={[styles.row, { minHeight: 40, borderRadius: radius.full, paddingLeft: space.m, paddingRight: space.s, backgroundColor: theme.sunken, gap: space.xs }]}
            >
              <Text kind="small">{tag}</Text>
              <X size={16} color={theme.muted} />
            </Pressable>
          ))}
        </View>
      ) : <Text kind="small" color="muted">{hint}</Text>}
    </View>
  );
}
