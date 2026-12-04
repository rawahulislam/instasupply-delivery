import { colors, fonts } from '@/theme';

export const tabScreenOptions = {
  headerShown: false,
  tabBarActiveTintColor: colors.text,
  tabBarInactiveTintColor: colors.faint,
  tabBarStyle: {
    backgroundColor: colors.surface,
    borderTopColor: colors.border,
    height: 84,
    paddingTop: 8,
  },
  tabBarLabelStyle: { fontSize: 11, fontFamily: fonts['600'] },
  sceneStyle: { backgroundColor: colors.bg },
};
