import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { HERO_VIDEO, LOCAL_PHOTOS } from "./credits";

const publicPath = (src: string) => join(process.cwd(), "public", src);

describe("credited local media", () => {
  it("ships every hero video file and poster it references", () => {
    for (const src of [...Object.values(HERO_VIDEO.mp4), ...Object.values(HERO_VIDEO.poster)]) {
      expect(existsSync(publicPath(src)), src).toBe(true);
      expect(statSync(publicPath(src)).size).toBeGreaterThan(0);
    }
  });

  it("keeps the mobile video small enough for phones", () => {
    expect(statSync(publicPath(HERO_VIDEO.mp4.small)).size).toBeLessThan(4 * 1024 * 1024);
  });

  it("credits every clip and local photo with a source and license", () => {
    expect(HERO_VIDEO.clips.length).toBeGreaterThan(0);
    for (const clip of HERO_VIDEO.clips) {
      expect(clip.creator).not.toBe("");
      expect(clip.url).toMatch(/^https:\/\/www\.pexels\.com\/video\//);
    }
    for (const photo of Object.values(LOCAL_PHOTOS)) {
      expect(existsSync(publicPath(photo.src)), photo.src).toBe(true);
      expect(photo.author).not.toBe("");
      expect(photo.license).toMatch(/^CC BY/);
      expect(photo.sourceUrl).toMatch(/^https:\/\/commons\.wikimedia\.org\//);
      expect(photo.alt.length).toBeGreaterThan(10);
    }
  });
});
