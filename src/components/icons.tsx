import {
  CakeSlice, Car, Coffee, Footprints, Gift, Heart, House, Package, Shirt, ShoppingCart, UtensilsCrossed,
  type LucideProps,
} from "lucide-react";
import type { QuestType } from "../lib/quest";

const MAP = {
  flowers: Gift,
  coffee: Coffee,
  dessert: CakeSlice,
  dinner: UtensilsCrossed,
  date: Heart,
  ride: Car,
  groceries: ShoppingCart,
  walk: Footprints,
  laundry: Shirt,
  home: House,
  errand: Package,
} satisfies Record<QuestType, unknown>;

export function TypeIcon({ type, ...props }: { type: QuestType } & LucideProps) {
  const Icon = MAP[type] ?? Package;
  return <Icon aria-hidden {...props} />;
}

export function HeartSolid({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className="heart-solid">
      <path
        fill="currentColor"
        d="M12 21.3l-1.5-1.3C5.4 15.4 2 12.3 2 8.5 2 5.4 4.4 3 7.5 3c1.7 0 3.4.8 4.5 2.1C13.1 3.8 14.8 3 16.5 3 19.6 3 22 5.4 22 8.5c0 3.8-3.4 6.9-8.5 11.5L12 21.3z"
      />
    </svg>
  );
}
