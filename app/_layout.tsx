import { ActivityIndicator, Text, View } from 'react-native';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFrameworkReady } from '@/hooks/useFrameworkReady';
import { ThemeProvider, useTheme } from '@/hooks/useTheme';
import { useMigration } from '@/hooks/useMigration';
import { useAutoBackup } from '@/hooks/useAutoBackup';
import { useDevSeed } from '@/hooks/useDevSeed';
import { useFirstRun } from '@/hooks/useFirstRun';
import { useNotifications } from '@/hooks/useNotifications';
import FirstRun from '@/components/onboarding/FirstRun';
import { installDevGlobals } from '@/services/devGlobals';

installDevGlobals();

function RootLayoutContent() {
  const { theme } = useTheme();
  const [fontsLoaded] = useFonts({
    Fraunces_500Medium: require('../assets/fonts/Fraunces-Medium.ttf'),
    Fraunces_500Medium_Italic: require('../assets/fonts/Fraunces-MediumItalic.ttf'),
    Fraunces_600SemiBold: require('../assets/fonts/Fraunces-SemiBold.ttf'),
    DMSans_400Regular: require('../assets/fonts/DMSans-Regular.ttf'),
    DMSans_500Medium: require('../assets/fonts/DMSans-Medium.ttf'),
    DMSans_600SemiBold: require('../assets/fonts/DMSans-SemiBold.ttf'),
  });
  const { isCompleted } = useMigration();
  const { ready: isDevSeedReady } = useDevSeed(isCompleted);
  const firstRun = useFirstRun(isCompleted && isDevSeedReady);
  const appReady = isCompleted && isDevSeedReady && firstRun.status === 'app';
  useAutoBackup();
  useNotifications(appReady);

  if (!fontsLoaded || (!appReady && firstRun.status === 'loading')) {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, backgroundColor: theme.colors.background }}>
      <ActivityIndicator color={theme.colors.primary} accessibilityLabel="Opening your calendar" />
      <Text style={{ color: theme.colors.textSecondary, fontSize: 13 }}>Opening your calendar…</Text>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
    </View>;
  }

  return (
    <SafeAreaProvider>
      {firstRun.status === 'welcome' ? (
        <FirstRun
          onStartLastPeriod={firstRun.startLastPeriod}
          onSkip={firstRun.skip}
          onImported={() => firstRun.complete('import')}
        />
      ) : (
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.colors.background } }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="+not-found" />
        </Stack>
      )}
      <StatusBar style={theme.isDark ? "light" : "dark"} />
    </SafeAreaProvider>
  );
}

export default function RootLayout() {
  useFrameworkReady();

  return (
    <ThemeProvider>
      <RootLayoutContent />
    </ThemeProvider>
  );
}
