import {
  Accessibility,
  Armchair,
  Backpack,
  Bed,
  BedDouble,
  Bike,
  Building2,
  Bus,
  Camera,
  Car,
  Coffee,
  Compass,
  Dices,
  Flame,
  Footprints,
  Hotel,
  House,
  Landmark,
  Leaf,
  Martini,
  Moon,
  Mountain,
  Music,
  PartyPopper,
  Plane,
  Rocket,
  Sailboat,
  ShoppingBag,
  Snowflake,
  Sparkles,
  Star,
  Sun,
  Tent,
  TreePine,
  Utensils,
  Waves,
  type LucideIcon,
} from "lucide-react";
import type {
  AccessibilityId,
  ActivityId,
  AtmosphereId,
  PaceId,
  StayTypeId,
  TransportModeId,
} from "@/domain/checkin/options";

export const ATMOSPHERE_ICONS: Record<AtmosphereId, LucideIcon> = {
  chill: Coffee,
  adventure: Compass,
  nightlife: Moon,
  culture: Landmark,
  nature: TreePine,
  foodie: Utensils,
  wellness: Leaf,
  social: PartyPopper,
};

export const ACTIVITY_ICONS: Record<ActivityId, LucideIcon> = {
  hiking: Footprints,
  beach_day: Sun,
  water_sports: Sailboat,
  snow_sports: Snowflake,
  biking: Bike,
  stargazing: Star,
  photography: Camera,
  museums: Landmark,
  markets: ShoppingBag,
  food_tours: Utensils,
  cafes: Coffee,
  cooking: Flame,
  live_music: Music,
  bars_clubs: Martini,
  games: Dices,
  hot_springs: Waves,
  yoga: Sparkles,
  theme_parks: Rocket,
};

export const PACE_ICONS: Record<PaceId, LucideIcon> = {
  relaxed: Armchair,
  balanced: Footprints,
  packed: Mountain,
};

export const TRANSPORT_ICONS: Record<TransportModeId, LucideIcon> = {
  drive: Car,
  transit: Bus,
  fly: Plane,
};

export const STAY_ICONS: Record<StayTypeId, LucideIcon> = {
  rental: House,
  hotel: Hotel,
  hostel: Backpack,
  camping: Tent,
};

export const ROOMING_ICONS = { shared_bed_ok: BedDouble, shared_room_ok: Bed, own_room: Building2 } as const;

export const ACCESSIBILITY_ICON: Record<AccessibilityId, LucideIcon> = {
  step_free: Accessibility,
  limited_walking: Footprints,
  quiet_space: Leaf,
  near_restroom: Building2,
};
