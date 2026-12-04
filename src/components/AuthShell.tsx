import { Truck } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';

import { Screen, Txt } from '@/components/ui';
import { colors, radius, space } from '@/theme';

export function AuthShell({ title, subtitle, children, step }: {
  title: string;
  subtitle: string;
  children: ReactNode;
  step?: string;
}) {
  return (
    <Screen scroll>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ paddingTop: space(12), gap: space(8) }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: radius.md,
                backgroundColor: colors.accent,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Truck size={22} color={colors.onAccent} strokeWidth={2.5} />
            </View>
            <Txt variant="heading">InstaSupply</Txt>
            {step ? (
              <Txt variant="caption" color={colors.faint} style={{ marginLeft: 'auto' }}>
                {step}
              </Txt>
            ) : null}
          </View>
          <View style={{ gap: space(2) }}>
            <Txt variant="display">{title}</Txt>
            <Txt color={colors.muted}>{subtitle}</Txt>
          </View>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}
