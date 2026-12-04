import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';

import { Logo } from '@/components/Logo';
import { Screen, Txt } from '@/components/ui';
import { colors, space } from '@/theme';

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
            <Logo size={30} color={colors.text} />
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
