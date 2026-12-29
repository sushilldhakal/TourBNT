import { useQuery } from '@tanstack/react-query';
import { type Href, router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Bell, Briefcase, Building2, FileText, Handshake, Heart, Hotel, KeyRound, LayoutDashboard, LifeBuoy, LogOut, MessageCircle, Newspaper, PenLine, Star, Trash2, UserRound } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import * as Api from '@/api';
import { ApiError } from '@/api/client';
import { ListRow } from '@/components/ListRow';
import { PrayerFlags } from '@/components/PrayerFlags';
import { SignInFirst } from '@/components/SignInFirst';
import { Text } from '@/components/Text';
import { Loading, Notice, Pill, Screen, SectionTitle } from '@/components/ui';
import { isStaff } from '@/lib/access';
import { SITE_URL } from '@/lib/config';
import { confirm, tell } from '@/lib/dialog';
import { useSession } from '@/store/session';
import { space } from '@/theme';

const open = (path: string) => void WebBrowser.openBrowserAsync(`${SITE_URL}${path}`);

export default function Profile() {
  const { user, ready, signOut, refresh } = useSession();
  const [error, setError] = useState<string | null>(null);
  const notifications = useQuery({ queryKey: ['me', 'notifications'], queryFn: Api.getNotifications, enabled: !!user });
  const conversations = useQuery({ queryKey: ['me', 'conversations'], queryFn: Api.getConversations, enabled: !!user });
  if (!ready) return <Loading />;

  const unread = notifications.data?.unreadCount ?? 0;
  const messages = conversations.data?.filter((c) => c.unreadCount).length ?? 0;

  const leave = async () => {
    setError(null);
    try {
      await signOut();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const remove = async () => {
    if (!user) return;
    if (!(await confirm('Delete your account?', 'Your profile, saved tours and messages are removed for good. This cannot be undone.', 'Delete account'))) return;
    setError(null);
    try {
      await Api.deleteAccount(user.id);
      await signOut().catch(() => refresh());
      tell('Your account is deleted');
    } catch (e) {
      // Accounts with bookings are kept by the API, so a person has to handle those.
      if (e instanceof ApiError && e.status === 409) {
        tell("We'll do this one for you", 'Your account has bookings that must stay on record. Send us the request and we will take care of it.');
        router.push({ pathname: '/contact', params: { subject: 'Please delete my account', message: 'Please delete my account and the personal data you do not have to keep.' } });
      } else setError((e as Error).message);
    }
  };

  return (
    <Screen top onRefresh={() => Promise.all([refresh(), user && notifications.refetch(), user && conversations.refetch()])}>
      <PrayerFlags count={10} height={30} />
      {user ? (
        <View>
          <Text kind="title">{user.name}</Text>
          <Text color="muted">{user.email}</Text>
        </View>
      ) : <SignInFirst icon={UserRound} title="Travel with an account" text="Save tours, follow your trips and talk to operators, here and on the website." />}
      {error && <Notice tone="bad">{error}</Notice>}
      {user && (
        <View>
          <ListRow icon={MessageCircle} title="Messages" onPress={() => router.push(isStaff(user.roles) ? '/work/message' as Href : '/messages')} end={messages ? <Pill tone="good" label={`${messages} new`} /> : undefined} />
          <ListRow icon={Bell} title="Notifications" onPress={() => router.push('/notifications')} end={unread ? <Pill tone="good" label={`${unread} new`} /> : undefined} />
          <ListRow icon={Star} title="My reviews" onPress={() => router.push('/my-reviews')} />
          <ListRow icon={PenLine} title="Your details" onPress={() => router.push(isStaff(user.roles) ? '/work/profile' as Href : '/edit-profile')} />
          <ListRow icon={KeyRound} title="Change password" onPress={() => router.push('/change-password')} />
          {isStaff(user.roles) && <ListRow icon={LayoutDashboard} title="Dashboard" onPress={() => router.push('/dashboard')} />}
          {isStaff(user.roles) && <ListRow icon={Heart} title="Saved tours" onPress={() => router.push('/saved')} />}
        </View>
      )}
      {user && user.roles !== 'admin' && (
        <View>
          <SectionTitle icon={Handshake} title="Work with TourBNT" />
          {user.roles !== 'seller' && <ListRow icon={Briefcase} title="Sell your tours" text="Apply as a tour operator" onPress={() => router.push('/apply-seller')} />}
          <ListRow icon={Hotel} title="List your business" text="Hotel, restaurant, guide, transport or advertising" onPress={() => router.push('/apply-partner')} />
        </View>
      )}
      <View>
        <SectionTitle title="TourBNT" />
        <ListRow icon={Newspaper} title="Travel stories" onPress={() => router.push('/stories')} />
        <ListRow icon={Building2} title="Tour operators" onPress={() => router.push('/agencies')} />
        <ListRow icon={LifeBuoy} title="Help and contact" onPress={() => router.push('/contact')} />
        <ListRow icon={FileText} title="Terms" onPress={() => open('/terms')} />
        <ListRow icon={FileText} title="Privacy" onPress={() => open('/privacy')} />
        <ListRow icon={FileText} title="Refund policy" onPress={() => open('/refund-policy')} />
      </View>
      {user && (
        <View style={{ marginTop: space.s }}>
          <ListRow icon={LogOut} title="Sign out" onPress={leave} />
          <ListRow icon={Trash2} danger title="Delete account" onPress={remove} />
        </View>
      )}
    </Screen>
  );
}
