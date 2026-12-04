import type { LucideIcon } from 'lucide-react-native';
import { Coffee, CupSoda, Droplets, Hand, Layers, Milk, Package, SprayCan } from 'lucide-react-native';

const ICONS: Record<string, LucideIcon> = {
  coffee: Coffee,
  milk: Milk,
  'cup-soda': CupSoda,
  package: Package,
  hand: Hand,
  'spray-can': SprayCan,
  droplets: Droplets,
  layers: Layers,
};

export function productIcon(name: string): LucideIcon {
  return ICONS[name] ?? Package;
}
