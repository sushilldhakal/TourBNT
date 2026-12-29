import { X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/Text';
import { Button, Field, styles } from '@/components/ui';
import { radius, space, useTheme } from '@/theme';
import { addTags } from './logic';

/** Short words, each with its own cross to take it away. */
export function TagsField({ label = 'Tags', value, onChange, hint = 'Several at once with commas between them.' }: { label?: string; value: string[]; onChange: (tags: string[]) => void; hint?: string }) {
  const theme = useTheme();
  const [text, setText] = useState('');
  const add = (typed: string) => {
    if (typed.trim()) onChange(addTags(value, typed));
    setText('');
  };
  return (
    <View style={{ gap: space.s }}>
      <View style={[styles.row, { alignItems: 'flex-end' }]}>
        <View style={{ flex: 1 }}>
          <Field
            label={label}
            value={text}
            // A comma ends a tag. What is still in the field when it loses focus counts too.
            onChangeText={(t) => (t.endsWith(',') ? add(t) : setText(t))}
            onSubmitEditing={() => add(text)}
            onEndEditing={() => add(text)}
            onBlur={() => add(text)}
            submitBehavior="submit"
            returnKeyType="done"
            autoCapitalize="none"
            placeholder="Add a tag"
          />
        </View>
        <Button kind="soft" title="Add" disabled={!text.trim()} onPress={() => add(text)} />
      </View>
      {value.length > 0 ? (
        <View style={[styles.row, { flexWrap: 'wrap' }]}>
          {value.map((tag) => (
            <Pressable
              key={tag}
              accessibilityRole="button"
              accessibilityLabel={`Remove the tag ${tag}`}
              hitSlop={4}
              onPress={() => onChange(value.filter((t) => t !== tag))}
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
