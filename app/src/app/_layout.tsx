import { Poppins_400Regular, Poppins_500Medium, Poppins_600SemiBold, Poppins_700Bold, useFonts } from '@expo-google-fonts/poppins';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { QueryClientProvider } from '@tanstack/react-query';
import { DefaultTheme, SplashScreen, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { View } from 'react-native';

import '../lib/polyfills';
import { BrandSplash } from '../components/brand';
import { queryClient, restoreSession, useSession } from '../lib/auth';
import { useT } from '../lib/i18n';
import { useSyncEngine } from '../lib/sync';
import { useColors } from '../lib/theme';

void SplashScreen.preventAutoHideAsync();
void restoreSession();

function SyncEngine() {
  useSyncEngine();
  return null;
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Poppins_400Regular,
    Poppins_500Medium,
    Poppins_600SemiBold,
    Poppins_700Bold,
    ...MaterialCommunityIcons.font,
  });
  const ready = useSession((s) => s.ready);
  const loggedIn = useSession((s) => !!s.token);
  const c = useColors();
  const t = useT();
  const loaded = (fontsLoaded || !!fontError) && ready;

  useEffect(() => {
    if (loaded) SplashScreen.hide();
  }, [loaded]);

  if (!loaded) return null;

  const navTheme = {
    ...DefaultTheme,
    colors: { ...DefaultTheme.colors, background: c.bg, card: c.surface, text: c.text, border: c.line, primary: c.accent },
  };

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider value={navTheme}>
        <StatusBar style="dark" />
        {loggedIn && <SyncEngine />}
        <View style={{ flex: 1 }}>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, animation: 'slide_from_right' }}>
            <Stack.Protected guard={loggedIn}>
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="item/[id]" />
              <Stack.Screen name="item/edit" />
              <Stack.Screen name="users" />
              <Stack.Screen name="sync" />
            </Stack.Protected>
            <Stack.Protected guard={!loggedIn}>
              <Stack.Screen name="login" options={{ animation: 'fade' }} />
            </Stack.Protected>
          </Stack>
          {/* Takes over from the native splash: the coin comes alive, then fades into the app. */}
          <BrandSplash title="Namami Stock" tagline={t('tagline')} />
        </View>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
