import type { AiOption } from "./ai-schemas";

/**
 * Finds options that are near-duplicates of an earlier one, so the group
 * isn't shown three versions of the same idea. Two options are duplicates
 * when they name the same destination with the same kind of stay and mostly
 * the same experiences.
 */

const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2));

function jaccard(a: Set<string>, b: Set<string>) {
  if (a.size === 0 && b.size === 0) return 1;
  let both = 0;
  for (const x of a) if (b.has(x)) both += 1;
  return both / (a.size + b.size - both);
}

export function nearDuplicateIndexes(options: AiOption[]): Set<number> {
  const dupes = new Set<number>();
  options.forEach((option, i) => {
    for (let j = 0; j < i; j++) {
      if (dupes.has(j)) continue;
      const other = options[j];
      const samePlace = jaccard(words(option.destination), words(other.destination)) >= 0.6;
      const sameStay = option.stay.type === other.stay.type;
      const experiences = jaccard(
        words(option.experiences.map((e) => e.name).join(" ")),
        words(other.experiences.map((e) => e.name).join(" ")),
      );
      if (samePlace && sameStay && experiences >= 0.5) {
        dupes.add(i);
        break;
      }
    }
  });
  return dupes;
}
