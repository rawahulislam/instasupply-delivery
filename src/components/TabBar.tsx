import { colors } from '@/theme';

export const tabScreenOptions = {
  headerShown: false,
  tabBarActiveTintColor: colors.accent,
  tabBarInactiveTintColor: colors.faint,
  tabBarStyle: {
    backgroundColor: colors.surface,
    borderTopColor: colors.border,
    height: 84,
    paddingTop: 8,
  },
  tabBarLabelStyle: { fontSize: 11, fontWeight: '600' as const },
  sceneStyle: { backgroundColor: colors.bg },
};
