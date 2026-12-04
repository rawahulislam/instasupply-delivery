import type { LucideIcon } from 'lucide-react-native';
import { View } from 'react-native';

import { colors } from '@/theme';

export function MapPin({ icon: Icon, tint = colors.accent, large = false }: { icon: LucideIcon; tint?: string; large?: boolean }) {
  const size = large ? 44 : 34;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: tint,
        borderWidth: 3,
        borderColor: colors.bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Icon size={size * 0.48} color={colors.onAccent} strokeWidth={2.5} />
    </View>
  );
}
