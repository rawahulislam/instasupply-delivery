import type { LucideIcon } from 'lucide-react-native';
import {
  BrickWall,
  Cable,
  Cylinder,
  Droplet,
  Glasses,
  Hammer,
  HardHat,
  Layers,
  LayoutGrid,
  Lightbulb,
  Nut,
  Package,
  PaintBucket,
  PaintRoller,
  Ruler,
  Zap,
} from 'lucide-react-native';

import { colors } from '@/theme';

const ICONS: Record<string, LucideIcon> = {
  ruler: Ruler,
  layers: Layers,
  'brick-wall': BrickWall,
  'paint-bucket': PaintBucket,
  'paint-roller': PaintRoller,
  nut: Nut,
  hammer: Hammer,
  cylinder: Cylinder,
  cable: Cable,
  lightbulb: Lightbulb,
  droplet: Droplet,
  'hard-hat': HardHat,
  glasses: Glasses,
  package: Package,
};

export function productIcon(name: string): LucideIcon {
  return ICONS[name] ?? Package;
}

// Each category gets an icon and a soft tint for its tiles and chips.
const CATEGORIES: Record<string, { icon: LucideIcon; tint: string; bg: string }> = {
  All: { icon: LayoutGrid, tint: colors.text, bg: colors.raised },
  Lumber: { icon: Ruler, tint: '#9A5B13', bg: '#F6EBDD' },
  'Drywall & Paint': { icon: PaintRoller, tint: '#4F46E5', bg: '#E9E8FB' },
  Fasteners: { icon: Hammer, tint: '#475569', bg: '#E8ECF1' },
  Concrete: { icon: BrickWall, tint: '#57534E', bg: '#ECEAE7' },
  Electrical: { icon: Zap, tint: '#B45309', bg: '#FCF0D9' },
  Plumbing: { icon: Droplet, tint: '#0369A1', bg: '#E0F0FA' },
  Safety: { icon: HardHat, tint: '#C2410C', bg: '#FCE9DD' },
};

export function categoryStyle(category: string) {
  return CATEGORIES[category] ?? { icon: Package, tint: colors.accent, bg: colors.accentSoft };
}
