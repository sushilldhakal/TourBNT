import type { LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { space } from '@/theme';
import { SectionTitle } from './ui';

/** A titled row that scrolls sideways. */
export function Shelf({ title, icon, action, onAction, children }: { title: string; icon?: LucideIcon; action?: string; onAction?: () => void; children: ReactNode }) {
  return (
    <View style={{ gap: space.m }}>
      <View style={{ paddingHorizontal: space.l }}><SectionTitle title={title} icon={icon} action={action} onAction={onAction} /></View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.m, paddingHorizontal: space.l }}>
        {children}
      </ScrollView>
    </View>
  );
}
