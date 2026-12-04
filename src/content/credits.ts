/**
 * Credits for locally hosted media. The hero montage and these two photos
 * were carried over from the earlier prototype, with the sources and
 * licenses recorded there and re-checked by eye here.
 */
export const HERO_VIDEO = {
  mp4: { small: "/video/hero-montage-720.mp4", large: "/video/hero-montage-1080.mp4" },
  poster: { webp: "/video/hero-poster.webp", jpg: "/video/hero-poster.jpg" },
  license: { name: "Pexels License", url: "https://www.pexels.com/license/" },
  /** The montage is silent, 19 seconds, and shows examples of travel, not a specific trip. */
  clips: [
    { shows: "Positano on the Amalfi Coast at dusk", creator: "Jari Volpato", url: "https://www.pexels.com/video/positano-from-the-sky-27642737/" },
    { shows: "A café terrace on a Paris street corner", creator: "Florian Delée", url: "https://www.pexels.com/video/charming-parisian-cafe-street-scene-31361879/" },
    { shows: "The torii gates of Fushimi Inari, Kyoto", creator: "Huu Huynh", url: "https://www.pexels.com/video/people-walking-through-a-tunnel-of-orange-tori-gates-17431744/" },
    { shows: "Cliffs and meadows in the Dolomites", creator: "Zlatin Georgiev", url: "https://www.pexels.com/video/aerial-footage-of-the-dolomite-mountains-in-italy-15708458/" },
    { shows: "Positano and the sea from above", creator: "Kelly", url: "https://www.pexels.com/video/aerial-view-of-the-town-of-positano-italy-20156118/" },
  ],
} as const;

export const LOCAL_PHOTOS = {
  berkeley: {
    src: "/media/berkeley-sather.jpg",
    width: 2400,
    height: 1606,
    alt: "Sather Tower lit at dusk above the UC Berkeley campus, with San Francisco Bay and the Marin hills behind",
    author: "Michael Pihulic",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Sather_Tower_and_Campanile_-_Michael_Pihulic_10.jpg",
  },
} as const;
