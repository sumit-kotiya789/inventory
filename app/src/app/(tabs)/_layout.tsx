import { Tabs } from 'expo-router/js-tabs';
import { useEffect, useState } from 'react';
import { Animated, Text, type ColorValue } from 'react-native';

import { Icon, type IconName } from '../../components/ui';
import { useRole } from '../../lib/auth';
import { useT } from '../../lib/i18n';
import { useIssueCount } from '../../lib/sync';
import { font, useColors } from '../../lib/theme';

/** Tab icon: when its tab is chosen it bounces 1 → 1.15 → 1. */
function TabIcon({ name, focused, color }: { name: IconName; focused: boolean; color: ColorValue }) {
  const [a] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (!focused) return;
    Animated.sequence([
      Animated.delay(120),
      Animated.spring(a, { toValue: 1.15, damping: 8, stiffness: 300, useNativeDriver: true }),
      Animated.spring(a, { toValue: 1, damping: 8, stiffness: 300, useNativeDriver: true }),
    ]).start();
  }, [a, focused]);
  return (
    <Animated.View style={{ transform: [{ scale: a }] }}>
      <Icon name={name} color={color as string} size={26} />
    </Animated.View>
  );
}

const icon = (name: IconName) =>
  function TabBarIcon(p: { focused: boolean; color: ColorValue }) {
    return <TabIcon name={name} {...p} />;
  };

const label = (text: string) =>
  function TabBarLabel({ focused, color }: { focused: boolean; color: ColorValue }) {
    return <Text style={{ fontSize: 12, lineHeight: 16, fontFamily: focused ? font.semibold : font.medium, color: color as string }}>{text}</Text>;
  };

export default function TabsLayout() {
  const t = useT();
  const c = useColors();
  const manager = useRole('manager');
  const issues = useIssueCount();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.accent,
        tabBarInactiveTintColor: c.muted,
        tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.line, borderTopWidth: 1, paddingTop: 6 },
        tabBarBadgeStyle: { backgroundColor: c.danger, color: '#FFFFFF', fontFamily: font.semibold },
      }}
    >
      <Tabs.Screen name="stock" options={{ title: t('stock'), tabBarLabel: label(t('stock')), tabBarIcon: icon('package-variant-closed') }} />
      <Tabs.Screen name="history" options={{ title: t('history'), tabBarLabel: label(t('history')), tabBarIcon: icon('history') }} />
      {/* Hidden for staff; the API also refuses /reports for them. */}
      <Tabs.Screen
        name="dashboard"
        options={{ title: t('dashboard'), tabBarLabel: label(t('dashboard')), tabBarIcon: icon('view-dashboard-outline'), href: manager ? undefined : null }}
      />
      <Tabs.Screen name="admin" options={{ title: t('admin'), tabBarLabel: label(t('admin')), tabBarIcon: icon('shield-crown-outline'), href: manager ? undefined : null }} />
      <Tabs.Screen name="more" options={{ title: t('more'), tabBarLabel: label(t('more')), tabBarIcon: icon('dots-horizontal'), tabBarBadge: issues || undefined }} />
    </Tabs>
  );
}
