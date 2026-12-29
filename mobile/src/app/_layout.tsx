import { Fraunces_700Bold } from '@expo-google-fonts/fraunces/700Bold';
import { NunitoSans_400Regular } from '@expo-google-fonts/nunito-sans/400Regular';
import { NunitoSans_600SemiBold } from '@expo-google-fonts/nunito-sans/600SemiBold';
import { NunitoSans_700Bold } from '@expo-google-fonts/nunito-sans/700Bold';
import { NunitoSans_800ExtraBold } from '@expo-google-fonts/nunito-sans/800ExtraBold';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { DarkTheme, DefaultTheme, type ErrorBoundaryProps, SplashScreen, Stack, ThemeProvider } from 'expo-router';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { TriangleAlert } from 'lucide-react-native';
import { useEffect } from 'react';
import { View } from 'react-native';
import { PlainHeadings } from '@/components/Text';
import { Empty } from '@/components/ui';
import { persistOptions, queryClient } from '@/lib/query';
import { SessionProvider } from '@/store/session';
import { font, useTheme } from '@/theme';

/** A link that opens the app on an inner screen still gets a way back to the tabs. */
export const unstable_settings = { initialRouteName: '(tabs)' };

void SplashScreen.preventAutoHideAsync();

export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, justifyContent: 'center', backgroundColor: theme.bg }}>
      <Empty icon={TriangleAlert} title="Something went wrong" text="The app hit a problem showing this screen." action="Try again" onAction={retry} />
    </View>
  );
}

export default function RootLayout() {
  const theme = useTheme();
  const [loaded, error] = useFonts({ Fraunces_700Bold, NunitoSans_400Regular, NunitoSans_600SemiBold, NunitoSans_700Bold, NunitoSans_800ExtraBold });
  const ready = loaded || !!error;
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return null;

  const base = theme.dark ? DarkTheme : DefaultTheme;
  return (
    <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
      <SessionProvider>
        <ThemeProvider value={{ ...base, colors: { ...base.colors, primary: theme.primary, background: theme.bg, card: theme.bg, text: theme.ink, border: theme.line } }}>
          <StatusBar style="auto" />
          <Stack
            // The dashboard uses the plain font for headings, as on the website.
            screenLayout={({ route, children }) => <PlainHeadings value={route.name.startsWith('work/')}>{children}</PlainHeadings>}
            screenOptions={{
              headerBackButtonDisplayMode: 'minimal',
              headerShadowVisible: false,
              headerTitleStyle: { fontFamily: font.bold, fontSize: 18 },
              headerTintColor: theme.ink,
              contentStyle: { backgroundColor: theme.bg },
            }}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="+not-found" options={{ title: '' }} />
            <Stack.Screen name="tour/[id]" options={{ title: '' }} />
            <Stack.Screen name="book/[id]" options={{ title: 'Book this tour' }} />
            <Stack.Screen name="booking/[id]" options={{ title: 'Your trip' }} />
            <Stack.Screen name="guest-booking" options={{ title: 'Your booking' }} />
            <Stack.Screen name="find-booking" options={{ title: 'Find a booking' }} />
            <Stack.Screen name="destination/[id]" options={{ title: '' }} />
            <Stack.Screen name="category/[id]" options={{ title: '' }} />
            <Stack.Screen name="agencies" options={{ title: 'Tour operators' }} />
            <Stack.Screen name="agency/[id]" options={{ title: '' }} />
            <Stack.Screen name="stories" options={{ title: 'Travel stories' }} />
            <Stack.Screen name="blog/[id]" options={{ title: '' }} />
            <Stack.Screen name="messages" options={{ title: 'Messages' }} />
            <Stack.Screen name="conversation/[id]" options={{ title: '' }} />
            <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
            <Stack.Screen name="review/[id]" options={{ title: 'Write a review' }} />
            <Stack.Screen name="my-reviews" options={{ title: 'My reviews' }} />
            <Stack.Screen name="contact" options={{ title: 'Send a message' }} />
            <Stack.Screen name="login" options={{ title: 'Sign in', presentation: 'modal' }} />
            <Stack.Screen name="signup" options={{ title: 'Create an account', presentation: 'modal' }} />
            <Stack.Screen name="forgot-password" options={{ title: 'Reset your password', presentation: 'modal' }} />
            <Stack.Screen name="edit-profile" options={{ title: 'Your details' }} />
            <Stack.Screen name="change-password" options={{ title: 'Change password' }} />
          </Stack>
        </ThemeProvider>
      </SessionProvider>
    </PersistQueryClientProvider>
  );
}
