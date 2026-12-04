import * as Haptics from 'expo-haptics';
import type { LucideIcon } from 'lucide-react-native';
import { AlertTriangle, Minus, Plus } from 'lucide-react-native';
import { type ComponentRef, forwardRef, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  type TextStyle,
  View,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { colors, font, radius, space, type } from '@/theme';

type Variant = keyof typeof type;

export function Txt({
  variant = 'body',
  color = colors.text,
  style,
  children,
  numberOfLines,
}: {
  variant?: Variant;
  color?: string;
  style?: TextStyle;
  children: ReactNode;
  numberOfLines?: number;
}) {
  return (
    <Text
      numberOfLines={numberOfLines}
      style={[type[variant], { color }, style, style?.fontWeight ? { fontFamily: font(style.fontWeight), fontWeight: undefined } : null]}>
      {children}
    </Text>
  );
}

export function Screen({
  children,
  scroll = false,
  edges = ['top'],
  padded = true,
}: {
  children: ReactNode;
  scroll?: boolean;
  edges?: Edge[];
  padded?: boolean;
}) {
  const inner = padded ? { paddingHorizontal: space(5) } : undefined;
  return (
    <SafeAreaView edges={edges} style={styles.screen}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={[inner, { paddingBottom: space(10) }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, inner]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

type ButtonKind = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger';

export function Button({
  title,
  onPress,
  kind = 'primary',
  icon: Icon,
  loading = false,
  disabled = false,
  style,
}: {
  title: string;
  onPress: () => void;
  kind?: ButtonKind;
  icon?: LucideIcon;
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const palette: Record<ButtonKind, { bg: string; fg: string; border: string }> = {
    primary: { bg: colors.ink, fg: colors.onInk, border: colors.ink },
    accent: { bg: colors.accent, fg: colors.onAccent, border: colors.accent },
    secondary: { bg: colors.raised, fg: colors.text, border: colors.border },
    ghost: { bg: 'transparent', fg: colors.text, border: 'transparent' },
    danger: { bg: 'transparent', fg: colors.danger, border: colors.danger + '55' },
  };
  const p = palette[kind];
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy: loading }}
      disabled={off}
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: p.bg, borderColor: p.border, opacity: off ? 0.45 : pressed ? 0.85 : 1 },
        pressed && { transform: [{ scale: 0.985 }] },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={p.fg} />
      ) : (
        <>
          {Icon ? <Icon size={18} color={p.fg} strokeWidth={2.25} /> : null}
          <Text style={[type.heading, { color: p.fg }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

export function Card({ children, style, onPress }: { children: ReactNode; style?: ViewStyle; onPress?: () => void }) {
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [styles.card, pressed && { backgroundColor: colors.raised }, style]}>
        {children}
      </Pressable>
    );
  }
  return <View style={[styles.card, style]}>{children}</View>;
}

export function IconBadge({
  icon: Icon,
  tint = colors.accent,
  size = 44,
  bg = colors.raised,
}: {
  icon: LucideIcon;
  tint?: string;
  size?: number;
  bg?: string;
}) {
  return (
    <View style={[styles.iconBadge, { width: size, height: size, borderRadius: size * 0.32, backgroundColor: bg }]}>
      <Icon size={size * 0.46} color={tint} strokeWidth={2} />
    </View>
  );
}

export type TextInputRef = ComponentRef<typeof TextInput>;

export const Field = forwardRef<TextInputRef, TextInputProps & { label: string; icon?: LucideIcon; hint?: string }>(
  function Field({ label, icon: Icon, hint, style, ...props }, ref) {
    return (
      <View style={{ gap: space(2) }}>
        <Txt variant="caption" color={colors.muted}>
          {label}
        </Txt>
        <View style={styles.field}>
          {Icon ? <Icon size={18} color={colors.muted} /> : null}
          <TextInput
            ref={ref}
            placeholderTextColor={colors.faint}
            selectionColor={colors.accent}
            style={[type.body, styles.fieldInput, style]}
            {...props}
          />
        </View>
        {hint ? (
          <Txt variant="label" color={colors.faint}>
            {hint}
          </Txt>
        ) : null}
      </View>
    );
  },
);

export function Pill({ label, color = colors.muted, icon: Icon, style }: { label: string; color?: string; icon?: LucideIcon; style?: ViewStyle }) {
  return (
    <View style={[styles.pill, { borderColor: color + '40', backgroundColor: color + '14' }, style]}>
      {Icon ? <Icon size={12} color={color} strokeWidth={2.5} /> : <View style={[styles.dot, { backgroundColor: color }]} />}
      <Text numberOfLines={1} style={[type.label, { color, fontSize: 12, flexShrink: 1 }]}>
        {label}
      </Text>
    </View>
  );
}

export function Stepper({ value, onChange, max = 20 }: { value: number; onChange: (n: number) => void; max?: number }) {
  if (value === 0) {
    return (
      <Pressable accessibilityLabel="Add to cart" onPress={() => onChange(1)} style={styles.addButton} hitSlop={8}>
        <Plus size={18} color={colors.onInk} strokeWidth={2.75} />
      </Pressable>
    );
  }
  return (
    <View style={styles.stepper}>
      <Pressable accessibilityLabel="Remove one" onPress={() => onChange(value - 1)} hitSlop={8} style={styles.stepBtn}>
        <Minus size={16} color={colors.text} strokeWidth={2.5} />
      </Pressable>
      <Text style={[type.heading, { color: colors.text, minWidth: 18, textAlign: 'center' }]}>{value}</Text>
      <Pressable
        accessibilityLabel="Add one"
        disabled={value >= max}
        onPress={() => onChange(value + 1)}
        hitSlop={8}
        style={[styles.stepBtn, value >= max && { opacity: 0.35 }]}>
        <Plus size={16} color={colors.text} strokeWidth={2.5} />
      </Pressable>
    </View>
  );
}

export function Banner({ tone = 'warning', title, body, icon: Icon = AlertTriangle }: {
  tone?: 'warning' | 'danger' | 'info' | 'success';
  title: string;
  body?: string;
  icon?: LucideIcon;
}) {
  const c = { warning: colors.warning, danger: colors.danger, info: colors.info, success: colors.success }[tone];
  return (
    <View style={[styles.banner, { borderColor: c + '55', backgroundColor: c + '14' }]}>
      <Icon size={20} color={c} />
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="heading" color={c}>
          {title}
        </Txt>
        {body ? (
          <Txt variant="label" color={colors.muted} style={{ fontWeight: '500', lineHeight: 18 }}>
            {body}
          </Txt>
        ) : null}
      </View>
    </View>
  );
}

export function EmptyState({ icon, title, body }: { icon: LucideIcon; title: string; body: string }) {
  return (
    <View style={styles.empty}>
      <IconBadge icon={icon} size={64} tint={colors.muted} />
      <Txt variant="heading">{title}</Txt>
      <Txt color={colors.muted} style={{ textAlign: 'center' }}>
        {body}
      </Txt>
    </View>
  );
}

export function Divider() {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border }} />;
}

export function Row({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center' }, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  button: {
    height: 54,
    borderRadius: radius.lg,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space(2),
    paddingHorizontal: space(5),
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: space(4),
  },
  iconBadge: { alignItems: 'center', justifyContent: 'center' },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    height: 54,
    paddingHorizontal: space(4),
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  fieldInput: { flex: 1, color: colors.text, height: '100%' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    maxWidth: '100%',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  addButton: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    backgroundColor: colors.raised,
    borderRadius: 12,
    padding: 4,
  },
  stepBtn: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  banner: {
    flexDirection: 'row',
    gap: space(3),
    padding: space(4),
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'flex-start',
  },
  empty: { alignItems: 'center', gap: space(3), paddingVertical: space(16), paddingHorizontal: space(8) },
});
