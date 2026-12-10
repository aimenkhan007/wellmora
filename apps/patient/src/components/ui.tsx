import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text as RNText, View, type PressableProps, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import { DEMO_DATA_LABEL } from '@wellmora/shared';
import { colors, font, radius } from '../theme';

type Weight = 'regular' | 'medium' | 'semibold' | 'bold';

export function Text({ weight = 'regular', style, ...p }: TextProps & { weight?: Weight }) {
  return <RNText {...p} style={[{ fontFamily: font[weight], color: colors.ink, fontSize: 15 }, style]} />;
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.border, padding: 16 }, style]}>
      {children}
    </View>
  );
}

export function Avatar({ initials, size = 44, bg = colors.teal, fg = '#fff' }: { initials: string; size?: number; bg?: string; fg?: string }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}
    >
      <Text weight="bold" style={{ color: fg, fontSize: size * 0.36 }}>
        {initials}
      </Text>
    </View>
  );
}

type Variant = 'primary' | 'mint' | 'outline' | 'outlineDark' | 'danger' | 'ghost';
const variants: Record<Variant, { bg: string; fg: string; border?: string }> = {
  primary: { bg: colors.teal, fg: '#fff' },
  mint: { bg: colors.mint, fg: colors.deepTeal },
  outline: { bg: '#fff', fg: colors.teal, border: colors.border },
  outlineDark: { bg: 'transparent', fg: '#fff', border: 'rgba(255,255,255,0.25)' },
  danger: { bg: colors.red, fg: '#fff' },
  ghost: { bg: 'transparent', fg: colors.teal },
};

export function Button({
  title,
  variant = 'primary',
  loading,
  style,
  textStyle,
  disabled,
  ...p
}: PressableProps & { title: string; variant?: Variant; loading?: boolean; style?: StyleProp<ViewStyle>; textStyle?: StyleProp<TextStyle> }) {
  const v = variants[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled || !!loading, busy: !!loading }}
      disabled={disabled || loading}
      {...p}
      style={({ pressed }) => [
        {
          backgroundColor: v.bg,
          borderColor: v.border ?? v.bg,
          borderWidth: v.border ? 1.5 : 0,
          borderRadius: radius.md,
          minHeight: 48,
          paddingHorizontal: 18,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={v.fg} /> : <Text weight="bold" style={[{ color: v.fg, fontSize: 16 }, textStyle]}>{title}</Text>}
    </Pressable>
  );
}

export function DemoBanner({ dark }: { dark?: boolean }) {
  return (
    <Text
      accessibilityRole="text"
      style={{ textAlign: 'center', fontSize: 11, color: dark ? 'rgba(255,255,255,0.6)' : colors.faint, paddingVertical: 4, letterSpacing: 0.3 }}
    >
      {DEMO_DATA_LABEL}
    </Text>
  );
}

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <View style={{ padding: 32, alignItems: 'center' }} accessibilityLabel={label}>
      <ActivityIndicator color={colors.teal} />
    </View>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Card style={{ borderColor: colors.redSoft, backgroundColor: '#FFF7F7', gap: 10 }}>
      <Text weight="semibold" style={{ color: colors.red }} accessibilityRole="alert">
        {message}
      </Text>
      {onRetry ? <Button title="Try again" variant="outline" onPress={onRetry} /> : null}
    </Card>
  );
}

export function Empty({ title, detail }: { title: string; detail?: string }) {
  return (
    <Card style={{ alignItems: 'center', paddingVertical: 28, gap: 4 }}>
      <Text weight="semibold">{title}</Text>
      {detail ? <Text style={{ color: colors.muted, textAlign: 'center' }}>{detail}</Text> : null}
    </Card>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <Text weight="semibold" accessibilityRole="header" style={{ color: '#2F4A46', fontSize: 15, marginTop: 8 }}>
      {children}
    </Text>
  );
}
