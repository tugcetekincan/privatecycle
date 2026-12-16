import { Tabs } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Calendar, TrendingUp, Lightbulb, SlidersHorizontal } from 'lucide-react-native';
import { useTheme } from '@/hooks/useTheme';

export default function TabLayout() {
  const { theme } = useTheme();
  // Android is edge-to-edge since SDK 54 (mandatory): the system navigation bar
  // is drawn over the app, so the fixed tab-bar height has to grow by the
  // bottom inset or the labels end up underneath it.
  const insets = useSafeAreaInsets();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.surface }} edges={['top']}>
      <Tabs
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: theme.colors.background },
          tabBarStyle: {
            backgroundColor: theme.colors.surface,
            borderTopWidth: 1,
            borderTopColor: theme.colors.border,
            paddingTop: 10,
            paddingBottom: 8 + insets.bottom,
            height: 76 + insets.bottom,
            elevation: 0,
            shadowOpacity: 0,
          },
          tabBarActiveTintColor: theme.colors.primary,
          tabBarInactiveTintColor: theme.colors.textTertiary,
          tabBarLabelStyle: {
            fontFamily: 'DMSans_500Medium',
            fontSize: 9.5,
            fontWeight: '500',
            letterSpacing: 0.2,
            marginTop: 3,
          },
          tabBarIconStyle: {
            marginBottom: 0,
          },
        }}>
        <Tabs.Screen
          name="index"
          options={{
            tabBarIcon: ({ color, focused }) => (
              <Calendar size={22} color={color} strokeWidth={focused ? 1.9 : 1.6} />
            ),
            tabBarLabel: 'Calendar',
            tabBarButtonTestID: 'tab-calendar',
          }}
        />
        <Tabs.Screen
          name="track"
          options={{
            tabBarIcon: ({ color, focused }) => (
              <TrendingUp size={22} color={color} strokeWidth={focused ? 1.9 : 1.6} />
            ),
            tabBarLabel: 'Overview',
            tabBarButtonTestID: 'tab-overview',
          }}
        />
        <Tabs.Screen
          name="insights"
          options={{
            tabBarIcon: ({ color, focused }) => (
              <Lightbulb size={22} color={color} strokeWidth={focused ? 1.9 : 1.6} />
            ),
            tabBarLabel: 'Insights',
            tabBarButtonTestID: 'tab-insights',
          }}
        />
        <Tabs.Screen
          name="settings"
          options={{
            tabBarIcon: ({ color, focused }) => (
              <SlidersHorizontal size={22} color={color} strokeWidth={focused ? 1.9 : 1.6} />
            ),
            tabBarLabel: 'Settings',
            tabBarButtonTestID: 'tab-settings',
          }}
        />
      </Tabs>
    </SafeAreaView>
  );
}
