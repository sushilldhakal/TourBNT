import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Map } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { deleteTour, getMyTours, type MyTour } from '@/api/work/tours';
import { SearchField, useSettled } from '@/components/form';
import { PagedList } from '@/components/PagedList';
import { Text } from '@/components/Text';
import { Card, Empty, styles } from '@/components/ui';
import { HeaderAdd, More, StatusPill, useAct, workScreen } from '@/components/work';
import { day, money, plural } from '@/lib/format';
import { useSession } from '@/store/session';
import { radius, space, useTheme } from '@/theme';

const LIST = ['me', 'work', 'tours', 'list'];

function TourRow({ tour, admin }: { tour: MyTour; admin: boolean }) {
  const theme = useTheme();
  const act = useAct(['me', 'work', 'tours'], ['me', 'work', 'summary'], ['tours']);
  const edit = () => router.push(`/work/tours/edit/${tour.id}`);
  return (
    <Card style={{ padding: 0, overflow: 'hidden' }}>
      <View style={[styles.row, { gap: 0, alignItems: 'stretch' }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${tour.title}`} onPress={edit} style={({ pressed }) => ({ flex: 1, flexDirection: 'row', gap: space.m, padding: space.m, opacity: pressed ? 0.6 : 1 })}>
          <Image source={tour.coverImage} contentFit="cover" style={{ width: 84, minHeight: 84, borderRadius: radius.s, backgroundColor: theme.sunken }} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text kind="strong" numberOfLines={2}>{tour.title}</Text>
            <Text kind="small" color="muted">{[tour.code, money(tour.price)].filter(Boolean).join(' · ')}</Text>
            {admin && !!tour.sellers && <Text kind="small" color="muted" numberOfLines={1}>By {tour.sellers}</Text>}
            <Text kind="small" color="muted">Added {day(tour.createdAt)}</Text>
            <Text kind="small" color="muted">Changed {day(tour.updatedAt)}</Text>
            <View style={{ alignSelf: 'flex-start', marginTop: space.xs }}><StatusPill status={tour.tourStatus} /></View>
          </View>
        </Pressable>
        <View style={{ paddingTop: space.xs }}>
          <More
            title={tour.title}
            actions={[
              { title: 'Edit', onPress: edit },
              { title: 'View as a traveller', onPress: () => router.push(`/tour/${tour.id}`) },
              { title: 'Delete tour', danger: true, onPress: () => act(() => deleteTour(tour.id), { title: `Delete “${tour.title}”?`, text: "This can't be undone.", action: 'Delete' }) },
            ]}
          />
        </View>
      </View>
    </Card>
  );
}

function Tours() {
  const admin = useSession().user?.roles === 'admin';
  const [text, setText] = useState('');
  const q = useSettled(text.trim());
  const add = () => router.push('/work/tours/add');
  return (
    <>
      <HeaderAdd label="Add a tour" onPress={add} />
      <PagedList
        gap={space.m}
        queryKey={[...LIST, q]}
        load={(page, signal) => getMyTours(page, q, signal)}
        header={(total) => (
          <View style={{ gap: space.s }}>
            <SearchField value={text} onChange={setText} placeholder="Search by name or code" />
            {!!total && <Text kind="small" color="muted">{plural(total, 'tour')}</Text>}
          </View>
        )}
        render={(tour) => <TourRow tour={tour} admin={admin} />}
        empty={q
          ? <Empty icon={Map} title="No tours found" text={`Nothing matches “${q}”.`} action="Clear the search" onAction={() => setText('')} />
          : <Empty icon={Map} title="No tours yet" text="Add your first tour with its itinerary, dates and price." action="Add a tour" onAction={add} />}
      />
    </>
  );
}

export default workScreen('/work/tours', 'All tours', Tours);
