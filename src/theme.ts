import { Platform, type TextStyle } from 'react-native';

// Dark, high-contrast palette with one electric accent. No emoji anywhere: icons are Lucide.
export const colors = {
  bg: '#0B0B0D',
  surface: '#141417',
  raised: '#1C1C21',
  border: '#27272E',
  text: '#F4F4F6',
  muted: '#9B9BA6',
  faint: '#5F5F6A',
  accent: '#C8F135',
  onAccent: '#0B0B0D',
  success: '#34D399',
  warning: '#FBBF24',
  danger: '#F87171',
  info: '#7DA7FF',
  overlay: 'rgba(11,11,13,0.72)',
} as const;

export const radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 } as const;

export const space = (n: number) => n * 4;

const family = Platform.select({ ios: 'System', default: undefined });

export const type = {
  display: { fontFamily: family, fontSize: 34, fontWeight: '800', letterSpacing: -1 },
  title: { fontFamily: family, fontSize: 24, fontWeight: '700', letterSpacing: -0.5 },
  heading: { fontFamily: family, fontSize: 17, fontWeight: '600', letterSpacing: -0.2 },
  body: { fontFamily: family, fontSize: 15, fontWeight: '400', lineHeight: 21 },
  label: { fontFamily: family, fontSize: 13, fontWeight: '600' },
  caption: { fontFamily: family, fontSize: 11, fontWeight: '700', letterSpacing: 1.1, textTransform: 'uppercase' },
  mono: { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: 13 },
} satisfies Record<string, TextStyle>;

export const shadow = {
  shadowColor: '#000',
  shadowOpacity: 0.35,
  shadowRadius: 24,
  shadowOffset: { width: 0, height: 12 },
  elevation: 12,
} as const;

// Google Maps dark style that matches the palette.
export const mapStyle = [
  { elementType: 'geometry', stylers: [{ color: '#16161a' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#8a8a94' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#16161a' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#2a2a31' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#3a3a44' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0e1622' }] },
  { featureType: 'administrative', elementType: 'geometry', stylers: [{ visibility: 'off' }] },
];
