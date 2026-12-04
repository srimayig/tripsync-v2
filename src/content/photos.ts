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

export type Photo = { src: string; alt: string };

/**
 * Destination library for the landing page and the sample previews
 * (Community Hub, My World). Every id was checked by eye against its
 * subject; alt text describes only what is visible. These are Unsplash
 * photographs, never presented as photos taken by TripSync users.
 */
export const LIBRARY = {
  // Yosemite National Park, California
  yosemiteElCapitan: { src: unsplash("1426604966848-d7adac402bff"), alt: "El Capitan's granite face above a meadow and pines in Yosemite Valley" },
  yosemiteValley: { src: unsplash("1506744038136-46273834b3fb"), alt: "Misty morning in Yosemite Valley with granite cliffs above a river" },
  yosemiteFalls: { src: unsplash("1562310503-a918c4c61e38"), alt: "Yosemite Falls reflected in a still pool beneath granite cliffs" },
  // San Francisco and the California coast
  goldenGateDusk: { src: unsplash("1449034446853-66c86144b0ad"), alt: "The Golden Gate Bridge at dusk seen from the headlands" },
  goldenGateDay: { src: unsplash("1501594907352-04cda38ebc29"), alt: "The Golden Gate Bridge over blue water on a clear day" },
  coastCove: { src: unsplash("1510414842594-a61c69b5ae57"), alt: "A rocky cove with turquoise water below coastal cliffs and trees" },
  coastSunset: { src: unsplash("1475924156734-496f6cac6ec1"), alt: "Waves on a rocky shore under a purple sunset sky" },
  // American Southwest
  monumentValley: { src: unsplash("1509316785289-025f5b846b35"), alt: "Red sandstone buttes rising from the desert floor in Monument Valley" },
  horseshoeBend: { src: unsplash("1474044159687-1ee9f3a51722"), alt: "The Colorado River curving around Horseshoe Bend's red canyon walls" },
  desertRoad: PHOTOS.desertRoad,
  camperVan: PHOTOS.roadTrip,
  // New York City
  nycSunset: { src: unsplash("1485871981521-5b1fd3805eee"), alt: "Midtown Manhattan and the Empire State Building at sunset" },
  nycSkyline: { src: unsplash("1534430480872-3498386e7856"), alt: "The Manhattan skyline from above on a hazy afternoon" },
  nycAerial: { src: unsplash("1499092346589-b9b6be3e94b2"), alt: "Lower Manhattan and the Brooklyn Bridge from the air" },
  nycTimesSquare: { src: unsplash("1496442226666-8d4d0e62e6e9"), alt: "Billboards and crowds in Times Square at golden hour" },
  nycBridgeNight: { src: unsplash("1518391846015-55a9cc003b25"), alt: "A lit-up bridge crossing the East River toward Manhattan at night" },
  // Tokyo and Kyoto, Japan
  tokyoNeon: { src: unsplash("1540959733332-eab4deabeeaf"), alt: "A neon-lit shopping street in Tokyo with people crossing" },
  tokyoShibuya: { src: unsplash("1542051841857-5f90071e7989"), alt: "Shibuya at night with illuminated billboards and traffic" },
  tokyoTower: { src: unsplash("1513407030348-c983a97b98d8"), alt: "Tokyo Tower rising over the city skyline at dusk" },
  tokyoAlley: { src: unsplash("1554797589-7241bb691973"), alt: "Lanterns and small food stalls in a narrow Tokyo alley" },
  tokyoShopfront: { src: unsplash("1480796927426-f609979314bd"), alt: "A traditional wooden shopfront with a noren curtain in Japan" },
  tokyoCrossing: { src: unsplash("1532236204992-f5e85c024202"), alt: "Pedestrians at a wide Tokyo crossing on a sunny day" },
  kyotoStreet: { src: unsplash("1493976040374-85c8e12f0c0e"), alt: "A stone lane in Kyoto leading to a five-story pagoda" },
  kyotoPagoda: { src: unsplash("1545569341-9eb8b30979d9"), alt: "A pagoda above autumn trees with Kyoto and mountains beyond" },
  fuji: { src: unsplash("1490806843957-31f4c9a91c65"), alt: "Snow-capped Mount Fuji framed by cherry blossoms" },
  // Paris, France
  parisEiffelRiver: { src: unsplash("1502602898657-3e91760cbb34"), alt: "The Eiffel Tower above the Seine at sunrise" },
  parisBridge: { src: unsplash("1499856871958-5b9627545d1a"), alt: "Ornate lamps on Pont Alexandre III in Paris at dusk" },
  parisStreet: { src: unsplash("1522093007474-d86e9bf7ba6f"), alt: "A Parisian street of stone buildings with the Eiffel Tower at the end" },
  parisGardens: { src: unsplash("1431274172761-fca41d930114"), alt: "The Eiffel Tower seen across gardens on a sunny day" },
  // Italy
  cinqueTerre: { src: unsplash("1516483638261-f4dbaf036963"), alt: "Colorful houses stacked on cliffs above the sea in Cinque Terre" },
  venice: { src: unsplash("1523906834658-6e24ef2386f9"), alt: "The Rialto Bridge over Venice's Grand Canal" },
  dolomitesLake: { src: unsplash("1470770841072-f978cf4d019e"), alt: "A wooden boathouse on a green alpine lake below Dolomite peaks" },
  dolomitesBoat: { src: unsplash("1476514525535-07fb3b4ae5f1"), alt: "The bow of a wooden rowboat on an emerald lake in the Dolomites" },
  // Wishlist
  santorini: { src: unsplash("1533105079780-92b9be482077"), alt: "White-washed walls and flowers above the Aegean Sea in Santorini" },
  halongBay: { src: unsplash("1528127269322-539801943592"), alt: "Limestone islands and boats in Ha Long Bay, Vietnam" },
  cappadocia: { src: unsplash("1530789253388-582c481c54b0"), alt: "Hot-air balloons over the rock formations of Cappadocia" },
  lofoten: { src: unsplash("1527004013197-933c4bb611b3"), alt: "A red-roofed fishing village below steep peaks in Lofoten, Norway" },
  skye: { src: unsplash("1470071459604-3b5ec3a7fe05"), alt: "Green ridges and cliffs under a dramatic sunrise on the Isle of Skye" },
  // People (no identifiable destination; used only where location isn't implied)
  friendsView: { src: unsplash("1529156069898-49953e39b3ac"), alt: "A group of friends sitting arm in arm, looking out over a view" },
  friendsSunset: { src: unsplash("1511632765486-a01980e01a18"), alt: "Four friends with arms around each other watching a hazy sunset" },
  friendsHike: { src: unsplash("1539635278303-d4002c07eae3"), alt: "Friends with backpacks laughing together on a mountain trail" },
  friendsPlanning: { src: unsplash("1522202176988-66273c2fd55f"), alt: "Friends around a table with laptops and coffee, making plans" },
} as const satisfies Record<string, Photo>;

export type PhotoKey = keyof typeof LIBRARY;
