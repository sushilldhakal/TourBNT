import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Clock, ImagePlus, Search, X } from 'lucide-react-native';
import { Image } from 'expo-image';
import { type ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, Switch, TextInput, View } from 'react-native';
import { longDate } from '@tourbnt/shared';
import { monthGrid, shiftMonth } from '@/lib/departures';
import { day, monthName, today } from '@/lib/format';
import { pickPhotos, uploadToGallery } from '@/lib/upload';
import { radius, space, TOUCH, useTheme } from '@/theme';
import { Sheet } from './Sheet';
import { Text } from './Text';
import { Button, Chip, Field, Notice, styles } from './ui';

export interface Option<T extends string = string> {
  value: T;
  label: string;
  text?: string;
}

/** Looks like a text field, opens something when pressed. */
function PressField({ label, value, placeholder, icon: Icon = ChevronDown, hint, error, disabled, onPress }: {
  label: string; value?: string; placeholder: string; icon?: typeof ChevronDown; hint?: string; error?: string | null; disabled?: boolean; onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: space.xs }}>
      <Text kind="label">{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value || placeholder}`}
        accessibilityState={{ disabled: !!disabled }}
        disabled={disabled}
        onPress={onPress}
        style={[styles.input, { flexDirection: 'row', alignItems: 'center', gap: space.s, backgroundColor: theme.surface, borderColor: error ? theme.danger : theme.line, opacity: disabled ? 0.5 : 1 }]}
      >
        <Text style={{ flex: 1 }} color={value ? 'ink' : 'muted'} numberOfLines={2}>{value || placeholder}</Text>
        <Icon size={20} color={theme.muted} />
      </Pressable>
      {error ? <Text kind="small" color="danger">{error}</Text> : hint ? <Text kind="small" color="muted">{hint}</Text> : null}
    </View>
  );
}

function OptionRow({ option, on, many, onPress }: { option: Option; on: boolean; many?: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole={many ? 'checkbox' : 'radio'}
      accessibilityState={{ checked: on }}
      onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: TOUCH + 4, paddingVertical: space.s, borderBottomWidth: 1, borderColor: theme.line, opacity: pressed ? 0.6 : 1 })}
    >
      <View style={{ flex: 1 }}>
        <Text kind={on ? 'strong' : 'body'}>{option.label}</Text>
        {!!option.text && <Text kind="small" color="muted">{option.text}</Text>}
      </View>
      {on && <Check size={22} color={theme.primary} />}
    </Pressable>
  );
}

/** A long list gets a search box. `onSearch` is for lists the API searches; otherwise the options are filtered here. */
function OptionList({ options, chosen, many, onPick, onSearch, busy }: {
  options: Option[]; chosen: string[]; many?: boolean; onPick: (value: string) => void; onSearch?: (text: string) => void; busy?: boolean;
}) {
  const theme = useTheme();
  const [text, setText] = useState('');
  const needle = text.trim().toLowerCase();
  const shown = onSearch || !needle ? options : options.filter((o) => `${o.label} ${o.text ?? ''}`.toLowerCase().includes(needle));
  return (
    <>
      {(onSearch || options.length > 8) && <SearchField value={text} onChange={(t) => { setText(t); onSearch?.(t); }} />}
      <FlatList
        style={{ flexGrow: 0, marginTop: space.s }}
        data={shown}
        keyExtractor={(o) => o.value}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => <OptionRow option={item} many={many} on={chosen.includes(item.value)} onPress={() => onPick(item.value)} />}
        ListEmptyComponent={busy ? <ActivityIndicator color={theme.primary} style={{ margin: space.xl }} /> : <Text center color="muted" style={{ paddingVertical: space.xl }}>Nothing found</Text>}
      />
    </>
  );
}

interface SelectProps<T extends string> {
  label: string;
  options: Option<T>[];
  value: T | null | undefined;
  onChange: (value: T) => void;
  placeholder?: string;
  hint?: string;
  error?: string | null;
  disabled?: boolean;
  onSearch?: (text: string) => void;
  busy?: boolean;
  /** What to show for a value that isn't among the options (yet). */
  valueLabel?: string;
}

export function Select<T extends string>({ label, options, value, onChange, placeholder = 'Choose', valueLabel, onSearch, busy, ...field }: SelectProps<T>) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <PressField label={label} value={options.find((o) => o.value === value)?.label ?? (value ? valueLabel ?? value : undefined)} placeholder={placeholder} onPress={() => setOpen(true)} {...field} />
      <Sheet still open={open} onClose={() => setOpen(false)} title={label}>
        <OptionList options={options} chosen={value ? [value] : []} onSearch={onSearch} busy={busy} onPick={(v) => { onChange(v as T); setOpen(false); }} />
      </Sheet>
    </>
  );
}

interface MultiSelectProps {
  label: string;
  options: Option[];
  value: string[];
  onChange: (value: string[]) => void;
  placeholder?: string;
  hint?: string;
  error?: string | null;
}

export function MultiSelect({ label, options, value, onChange, placeholder = 'Choose', ...field }: MultiSelectProps) {
  const [open, setOpen] = useState(false);
  const names = value.map((v) => options.find((o) => o.value === v)?.label ?? v);
  return (
    <>
      <PressField label={label} value={names.join(', ')} placeholder={placeholder} onPress={() => setOpen(true)} {...field} />
      <Sheet still open={open} onClose={() => setOpen(false)} title={label} footer={<Button title="Done" onPress={() => setOpen(false)} />}>
        <OptionList many options={options} chosen={value} onPick={(v) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v])} />
      </Sheet>
    </>
  );
}

export function Toggle({ label, text, value, onChange, disabled }: { label: string; text?: string; value: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: TOUCH }}>
      <View style={{ flex: 1 }}>
        <Text kind="strong">{label}</Text>
        {!!text && <Text kind="small" color="muted">{text}</Text>}
      </View>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} disabled={disabled} trackColor={{ true: theme.primary, false: theme.line }} />
    </View>
  );
}

/** Keeps what was typed ("12.") while telling the form the number. Empty is null. */
export function NumberField({ label, value, onChange, whole, prefix, ...props }: {
  label: string; value: number | null | undefined; onChange: (value: number | null) => void; whole?: boolean; prefix?: string; hint?: string; error?: string | null; placeholder?: string;
}) {
  const [text, setText] = useState(value == null ? '' : String(value));
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if ((text === '' ? null : Number(text)) !== (value ?? null)) setText(value == null ? '' : String(value));
  }
  return (
    <Field
      label={prefix ? `${label} (${prefix})` : label}
      value={text}
      keyboardType={whole ? 'number-pad' : 'decimal-pad'}
      onChangeText={(raw) => {
        let next = raw.replace(',', '.').replace(whole ? /\D/g : /[^\d.]/g, '');
        const dot = next.indexOf('.');
        if (dot >= 0) next = next.slice(0, dot + 1) + next.slice(dot + 1).replace(/\./g, '');
        setText(next);
        const number = next === '' || next === '.' ? null : Number(next);
        setSeen(number);
        onChange(number);
      }}
      {...props}
    />
  );
}

/** A calendar day, "2027-01-31". Any day can be chosen unless `min` or `max` say otherwise. */
export function DateField({ label, value, onChange, min, max, clearable, ...field }: {
  label: string; value: string | null | undefined; onChange: (day: string | null) => void; min?: string; max?: string; clearable?: boolean; hint?: string; error?: string | null; disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <PressField label={label} value={day(value)} placeholder="Choose a day" icon={CalendarDays} onPress={() => setOpen(true)} {...field} />
      <Sheet open={open} onClose={() => setOpen(false)} title={label} footer={clearable && value ? <Button kind="soft" title="No date" onPress={() => { onChange(null); setOpen(false); }} /> : undefined}>
        <MonthPicker value={value?.slice(0, 10) ?? null} min={min} max={max} onChange={(d) => { onChange(d); setOpen(false); }} />
      </Sheet>
    </>
  );
}

/** `mark` colours days, for example the ones that are taken. */
export function MonthPicker({ value, onChange, min, max, mark, onMonth }: {
  value: string | null; onChange: (day: string) => void; min?: string; max?: string; mark?: (day: string) => 'good' | 'warn' | 'bad' | undefined; onMonth?: (month: string) => void;
}) {
  const theme = useTheme();
  const [month, setMonth] = useState((value || (min && min > today() ? min : today())).slice(0, 7));
  const go = (by: number) => {
    const next = shiftMonth(month, by);
    setMonth(next);
    onMonth?.(next);
  };
  const arrow = (by: 1 | -1) => {
    const Icon = by < 0 ? ChevronLeft : ChevronRight;
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={by < 0 ? 'Previous month' : 'Next month'} onPress={() => go(by)} style={{ width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' }}>
        <Icon size={24} color={theme.ink} />
      </Pressable>
    );
  };
  return (
    <View>
      <View style={styles.row}>
        {arrow(-1)}
        <Text kind="strong" center style={{ flex: 1 }} accessibilityLiveRegion="polite">{monthName(month)}</Text>
        {arrow(1)}
      </View>
      <View style={{ flexDirection: 'row' }}>
        {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => <Text key={d} kind="small" color="muted" center style={{ flex: 1 }}>{d}</Text>)}
      </View>
      {monthGrid(month).map((week, i) => (
        <View key={i} style={{ flexDirection: 'row' }}>
          {week.map((d, j) => {
            if (!d) return <View key={j} style={{ flex: 1 }} />;
            const off = (!!min && d < min.slice(0, 10)) || (!!max && d > max.slice(0, 10));
            const on = d === value;
            const tone = mark?.(d);
            const soft = { good: theme.goodSoft, warn: theme.warnSoft, bad: theme.dangerSoft };
            return (
              <Pressable key={d} accessibilityRole="button" accessibilityLabel={longDate(d)} accessibilityState={{ disabled: off, selected: on }} disabled={off} onPress={() => onChange(d)} style={{ flex: 1, height: 46, padding: 2 }}>
                <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: radius.s, backgroundColor: on ? theme.primary : tone ? soft[tone] : 'transparent', borderWidth: d === today() && !on ? 1.5 : 0, borderColor: theme.primary }}>
                  <Text style={{ color: on ? theme.onPrimary : theme.ink, opacity: off ? 0.3 : 1 }}>{Number(d.slice(8))}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const TIMES: Option[] = Array.from({ length: 96 }, (_, i) => {
  const time = `${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`;
  return { value: time, label: time };
});

/** "14:30", in steps of a quarter hour. */
export function TimeField({ label, value, onChange, clearable, ...field }: { label: string; value: string | null | undefined; onChange: (time: string | null) => void; clearable?: boolean; hint?: string; error?: string | null }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <PressField label={label} value={value ?? undefined} placeholder="Choose a time" icon={Clock} onPress={() => setOpen(true)} {...field} />
      <Sheet still open={open} onClose={() => setOpen(false)} title={label} footer={clearable && value ? <Button kind="soft" title="No time" onPress={() => { onChange(null); setOpen(false); }} /> : undefined}>
        <OptionList options={TIMES} chosen={value ? [value] : []} onPick={(v) => { onChange(v); setOpen(false); }} />
      </Sheet>
    </>
  );
}

export function SearchField({ value, onChange, placeholder = 'Search' }: { value: string; onChange: (text: string) => void; placeholder?: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.input, { flexDirection: 'row', alignItems: 'center', gap: space.s, paddingVertical: 0, backgroundColor: theme.surface, borderColor: theme.line }]}>
      <Search size={20} color={theme.muted} />
      <TextInput
        accessibilityLabel={placeholder}
        placeholder={placeholder}
        placeholderTextColor={theme.muted}
        value={value}
        onChangeText={onChange}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        style={{ flex: 1, minWidth: 0, height: TOUCH, fontFamily: 'Mukta_400Regular', fontSize: 16, color: theme.ink, outlineWidth: 0 }}
      />
      {!!value && <Pressable accessibilityRole="button" accessibilityLabel="Clear" hitSlop={12} onPress={() => onChange('')}><X size={18} color={theme.muted} /></Pressable>}
    </View>
  );
}

/** Waits until typing stops, so a list isn't loaded for every letter. */
export function useSettled<T>(value: T, ms = 350): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/** A row of filters that scrolls sideways. */
export function Filters<T extends string>({ options, value, onChange }: { options: Option<T>[]; value: T; onChange: (value: T) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginHorizontal: -space.l }} contentContainerStyle={{ gap: space.s, paddingHorizontal: space.l }}>
      {options.map((o) => <Chip key={o.value} label={o.label} on={o.value === value} onPress={() => onChange(o.value)} />)}
    </ScrollView>
  );
}

/** One picture: shows it, replaces it, or takes it away. The new one is uploaded to the gallery at once. */
export function PhotoField({ label, value, onChange, hint, children }: { label: string; value: string | null | undefined; onChange: (url: string | null) => void; hint?: string; children?: ReactNode }) {
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pick = async () => {
    setError(null);
    try {
      const files = await pickPhotos();
      if (!files.length) return;
      setBusy(true);
      const [url] = await uploadToGallery(files);
      if (url) onChange(url);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: space.s }}>
      <Text kind="label">{label}</Text>
      {!!value && <Image source={value} contentFit="cover" style={{ width: '100%', aspectRatio: 1.7, borderRadius: radius.m, backgroundColor: theme.sunken }} />}
      {error && <Notice tone="bad">{error}</Notice>}
      <View style={[styles.row, { flexWrap: 'wrap' }]}>
        <Button kind="soft" icon={ImagePlus} title={value ? 'Change photo' : 'Add a photo'} busy={busy} onPress={pick} />
        {!!value && <Button kind="plain" title="Remove" onPress={() => onChange(null)} />}
        {children}
      </View>
      {!!hint && <Text kind="small" color="muted">{hint}</Text>}
    </View>
  );
}
