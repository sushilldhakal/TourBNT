import { Image } from 'expo-image';
import { router } from 'expo-router';
import { MapPin } from 'lucide-react-native';
import { View } from 'react-native';
import * as Api from '@/api';
import type { TourFilters } from '@/api';
import { plural } from '@/lib/format';
import { toPlainText } from '@/lib/richText';
import { radius, space, useTheme } from '@/theme';
import { PagedList } from './PagedList';
import { Text } from './Text';
import { TourCard } from './TourCard';
import { Empty } from './ui';

/** The tours of one place or category, under its picture and text. */
export function FilteredTours({ filters, title, text, image }: { filters: TourFilters; title?: string; text?: string; image?: string | null }) {
  const theme = useTheme();
  const about = toPlainText(text);
  return (
    <PagedList
      queryKey={['tours', filters]}
      load={(page, signal) => Api.getTours(page, filters, signal)}
      render={(tour) => <TourCard tour={tour} wide />}
      header={(total) => (
        <View style={{ gap: space.s }}>
          {!!image && <Image source={image} contentFit="cover" style={{ width: '100%', aspectRatio: 1.9, borderRadius: radius.m, backgroundColor: theme.sunken }} />}
          {!!title && <Text kind="title">{title}</Text>}
          {!!about && <Text>{about}</Text>}
          {!!total && <Text kind="small" color="muted">{plural(total, 'tour')}</Text>}
        </View>
      )}
      empty={<Empty icon={MapPin} title="No tours here yet" text="Other places have trips you can book today." action="Explore tours" onAction={() => router.navigate('/explore')} />}
    />
  );
}
