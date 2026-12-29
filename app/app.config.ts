import type { ExpoConfig } from 'expo/config';

// EXPO_PUBLIC_API_URL comes from .env locally and from eas.json "env" on EAS builds.
const apiUrl = process.env.EXPO_PUBLIC_API_URL ?? '';

const config: ExpoConfig = {
  name: 'Namami Stock',
  slug: 'box-stock',
  scheme: 'boxstock',
  version: '1.0.9',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  ios: { supportsTablet: true, bundleIdentifier: 'com.boxstock.app' },
  android: {
    package: 'com.boxstock.app',
    versionCode: 10, // bump on every APK sent to the shop, so Android installs it as an update
    adaptiveIcon: {
      backgroundColor: '#2A0509',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
  },
  web: { favicon: './assets/favicon.png' },
  plugins: [
    'expo-router',
    ['expo-splash-screen', { image: './assets/splash-icon.png', imageWidth: 200, backgroundColor: '#F4EFE9' }],
    'expo-font',
    'expo-secure-store',
    'expo-sqlite',
    'expo-image',
    [
      'expo-image-picker',
      {
        photosPermission: 'Namami Stock uses your photos to set item pictures.',
        cameraPermission: 'Namami Stock uses the camera to photograph items.',
        microphonePermission: false,
      },
    ],
    // Plain http:// is only allowed when the API itself is http (LAN / testing). Use https in production.
    ['expo-build-properties', { android: { usesCleartextTraffic: apiUrl.startsWith('http://') } }],
  ],
  extra: { eas: { projectId: '699cd793-677a-4c24-af6c-20addfce5a46' } },
};

export default config;
