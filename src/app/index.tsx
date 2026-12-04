import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';

import { useAuth } from '@/lib/auth';
import { colors } from '@/theme';

export default function Index() {
  const { ready, session, verified, profile } = useAuth();

  if (!ready || (session && verified && !profile)) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  if (!session || !verified || !profile) return <Redirect href="/sign-in" />;
  return <Redirect href={profile.role === 'driver' ? '/driver' : '/customer'} />;
}
