import { useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Globe, Map as MapIcon, MapPin, Phone } from 'lucide-react-native';
import { Linking, View } from 'react-native';
import * as Api from '@/api';
import { ListRow } from '@/components/ListRow';
import { QueryView } from '@/components/QueryView';
import { RichText } from '@/components/RichText';
import { Text } from '@/components/Text';
import { TourCard } from '@/components/TourCard';
import { Rating, Screen, SectionTitle } from '@/components/ui';
import { safeLink } from '@/lib/richText';
import { space } from '@/theme';

const open = (url: string) => void Linking.openURL(url).catch(() => {});

export default function AgencyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useQuery({ queryKey: ['agency', id], queryFn: () => Api.getAgency(id) });
  return (
    <QueryView query={query}>
      {({ agency, tours }) => {
        const website = agency.website && safeLink(/^https?:/i.test(agency.website) ? agency.website : `https://${agency.website}`);
        return (
          <Screen onRefresh={() => query.refetch()}>
            <Stack.Screen options={{ title: agency.name }} />
            <View style={{ gap: space.xs }}>
              <Text kind="title">{agency.name}</Text>
              <Rating value={agency.rating} count={agency.reviewCount} />
            </View>
            <RichText content={agency.description} />
            <View>
              {!!agency.phone && <ListRow icon={Phone} title={agency.phone} text="Call" onPress={() => open(`tel:${agency.phone!.replace(/[^\d+]/g, '')}`)} />}
              {!!website && <ListRow icon={Globe} title={agency.website!} text="Website" onPress={() => open(website)} />}
              {!!agency.location && <ListRow icon={MapPin} title={agency.location} text="Open in maps" onPress={() => open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(agency.location!)}`)} />}
            </View>
            {tours.length > 0 && <SectionTitle icon={MapIcon} title="Their tours" />}
            {tours.map((t) => <TourCard key={t.id} tour={t} wide />)}
          </Screen>
        );
      }}
    </QueryView>
  );
}
