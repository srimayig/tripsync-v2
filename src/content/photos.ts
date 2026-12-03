/** Destination photography (Unsplash license). Keep alt text descriptive. */
function unsplash(id: string) {
  return `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&q=80&w=2000`;
}

export const PHOTOS = {
  roadTrip: {
    src: unsplash("1469854523086-cc02fe5d8800"),
    alt: "A yellow camper van driving toward red rock formations under a blue sky",
  },
  tent: {
    src: unsplash("1504280390367-361c6d9f38f4"),
    alt: "View of a pine forest through the open door of a tent",
  },
  alpineLake: {
    src: unsplash("1501785888041-af3ef285b470"),
    alt: "Rowboats on a turquoise alpine lake surrounded by mountains",
  },
  oldTown: {
    src: unsplash("1527631746610-bca00a040d60"),
    alt: "A traveler with a backpack walking down a narrow cobblestone street",
  },
  desertRoad: {
    src: unsplash("1500530855697-b586d89ba3ee"),
    alt: "An empty road winding through red desert rocks toward a mountain",
  },
} as const;

/** One photo per landscape in the check-in (ids match LANDSCAPES). */
export const LANDSCAPE_PHOTOS = {
  beach: {
    src: unsplash("1507525428034-b723cf961d3e"),
    alt: "Waves rolling onto a sandy beach at sunset",
  },
  mountains: {
    src: unsplash("1464822759023-fed622ff2c3b"),
    alt: "Pine trees in front of snow-capped mountains",
  },
  lake: PHOTOS.alpineLake,
  forest: {
    src: unsplash("1448375240586-882707db888b"),
    alt: "Misty light through a dense forest",
  },
  city: {
    src: unsplash("1477959858617-67f85cf4f1df"),
    alt: "A city skyline beside a lake at dusk",
  },
  desert: PHOTOS.desertRoad,
  snow: {
    src: unsplash("1483728642387-6c3bdd6c93e5"),
    alt: "Snowy mountain peaks under a clear evening sky",
  },
} as const;
