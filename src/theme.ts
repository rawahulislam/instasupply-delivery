import type { TextStyle } from 'react-native';

// InstaSupply brand: ink black, warm off-white, one green accent, Plus Jakarta
// Sans (the typeface on instasupply.ca). No emoji anywhere: icons are Lucide.
export const colors = {
  bg: '#F3F3F1',
  surface: '#FFFFFF',
  raised: '#EEEEEB',
  border: '#E2E2DE',
  text: '#0A0A0A',
  muted: '#62625D',
  faint: '#9E9E98',
  accent: '#1E9E5A',
  accentSoft: '#E3F4EA',
  onAccent: '#FFFFFF',
  ink: '#0A0A0A', // black brand panels
  onInk: '#FFFFFF',
  inkMuted: '#A3A39C',
  success: '#1E9E5A',
  warning: '#C77700',
  danger: '#D92D20',
  info: '#2563EB',
  overlay: 'rgba(10,10,10,0.45)',
} as const;

export const radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 } as const;

export const space = (n: number) => n * 4;

// One font file per weight: Android can't synthesise weights for custom fonts.
export const fonts = {
  '400': 'PlusJakartaSans_400Regular',
  '500': 'PlusJakartaSans_500Medium',
  '600': 'PlusJakartaSans_600SemiBold',
  '700': 'PlusJakartaSans_700Bold',
  '800': 'PlusJakartaSans_800ExtraBold',
} as const;
type Weight = keyof typeof fonts;

/** fontFamily for a weight ('bold' and 'normal' included). */
export function font(weight: TextStyle['fontWeight'] = '400'): string {
  const w = weight === 'bold' ? '700' : weight === 'normal' ? '400' : String(weight);
  return fonts[(w in fonts ? w : '400') as Weight];
}

export const type = {
  display: { fontFamily: fonts['800'], fontSize: 32, letterSpacing: -1 },
  title: { fontFamily: fonts['700'], fontSize: 23, letterSpacing: -0.5 },
  heading: { fontFamily: fonts['700'], fontSize: 16, letterSpacing: -0.2 },
  body: { fontFamily: fonts['400'], fontSize: 15, lineHeight: 21 },
  label: { fontFamily: fonts['600'], fontSize: 13 },
  caption: { fontFamily: fonts['700'], fontSize: 11, letterSpacing: 1.1, textTransform: 'uppercase' },
  mono: { fontFamily: fonts['500'], fontSize: 13, letterSpacing: 0.4 },
} satisfies Record<string, TextStyle>;

export const shadow = {
  shadowColor: '#0A0A0A',
  shadowOpacity: 0.08,
  shadowRadius: 18,
  shadowOffset: { width: 0, height: 8 },
  elevation: 6,
} as const;
