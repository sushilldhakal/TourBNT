import type { ConfigContext, ExpoConfig } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'TourBNT',
  slug: 'tourbnt',
  version: '1.0.0',
  orientation: 'portrait',
  scheme: 'tourbnt',
  userInterfaceStyle: 'automatic',
  icon: './assets/images/icon.png',
  ios: { bundleIdentifier: 'com.tourbnt.app', supportsTablet: true, config: { usesNonExemptEncryption: false } },
  android: {
    package: 'com.tourbnt.app',
    adaptiveIcon: {
      backgroundColor: '#0B2F45',
      foregroundImage: './assets/images/android-icon-foreground.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
  },
  web: { output: 'single', favicon: './assets/images/favicon.png' },
  plugins: [
    'expo-router',
    'expo-font',
    'expo-image',
    'expo-web-browser',
    ['expo-image-picker', { photosPermission: 'TourBNT uses the photos you choose for your tours, stories and profile.', cameraPermission: false, microphonePermission: false }],
    ['expo-splash-screen', { backgroundColor: '#0B2F45', image: './assets/images/splash-icon.png', imageWidth: 160 }],
  ],
  experiments: { typedRoutes: true, reactCompiler: true },
});
