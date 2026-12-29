import { type Href, router } from 'expo-router';
import { BedDouble, Compass, type LucideIcon, Sparkles, Truck, Utensils } from 'lucide-react-native';
import { View } from 'react-native';
import type { RequestRole, RequestStatus } from '@/api/work/operations';
import { Text } from '@/components/Text';
import { Pill, styles, type Tone } from '@/components/ui';
import { useTheme } from '@/theme';

export const ROLE: Record<RequestRole, { label: string; icon: LucideIcon }> = {
  accommodation: { label: 'Stay', icon: BedDouble },
  meals: { label: 'Meals', icon: Utensils },
  guide: { label: 'Guide', icon: Compass },
  transport: { label: 'Transport', icon: Truck },
  other: { label: 'Activity', icon: Sparkles },
};
export const roleOf = (role: string) => ROLE[role as RequestRole] ?? ROLE.other;

/** A request's state in the words of whoever reads it: the operator who asked, or the business that has to answer. */
const STATUS: Record<RequestStatus, { asked: string; mine: string; tone: Tone }> = {
  declined: { asked: 'Declined', mine: 'Declined', tone: 'bad' },
  expired: { asked: 'No reply', mine: 'Expired', tone: 'bad' },
  countered: { asked: 'Change proposed', mine: 'Countered', tone: 'warn' },
  pending: { asked: 'Waiting for reply', mine: 'Needs reply', tone: 'warn' },
  held: { asked: 'Held, not confirmed', mine: 'Held', tone: 'calm' },
  confirmed: { asked: 'Confirmed', mine: 'Confirmed', tone: 'good' },
};
export const requestStatus = (status: string) => STATUS[status as RequestStatus] ?? STATUS.pending;
export const RequestPill = ({ status, mine }: { status: string; mine?: boolean }) => <Pill tone={requestStatus(status).tone} label={requestStatus(status)[mine ? 'mine' : 'asked']} />;

/** An icon with a short line after it. */
export function IconLine({ icon: Icon, children, tone = 'muted' }: { icon: LucideIcon; children: string; tone?: 'muted' | 'danger' | 'warn' }) {
  const theme = useTheme();
  return (
    <View style={[styles.row, { alignItems: 'flex-start' }]}>
      <Icon size={16} color={theme[tone]} style={{ marginTop: 3 }} />
      <Text kind={tone === 'muted' ? 'small' : 'label'} color={tone} style={{ flex: 1 }}>{children}</Text>
    </View>
  );
}

export const openTour = (tourId: string, dayIndex?: number) => router.push(`/work/tours/edit/${tourId}${dayIndex === undefined ? '' : `?day=${dayIndex}`}` as Href);
