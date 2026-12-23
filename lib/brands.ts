// The brands to pick from when looking for gas or food along the route. Shared by the server and the browser.

export type BrandKind = "gas" | "food";
/** The first few are always shown; the rest are under "More". */
export const BRANDS: Record<BrandKind, { shown: number; names: string[] }> = {
  gas: { shown: 2, names: ["Buc-ee's", "RaceTrac", "Wawa", "QuikTrip", "Love's", "Pilot", "Flying J", "Sheetz", "Circle K", "Shell", "Exxon", "Chevron", "BP", "Costco", "Sam's Club"] },
  food: { shown: 4, names: ["Chick-fil-A", "McDonald's", "Waffle House", "Taco Bell", "Wendy's", "Burger King", "Whataburger", "Cook Out", "Zaxby's", "Raising Cane's", "Popeyes", "Subway", "Five Guys", "Cracker Barrel", "Starbucks", "Dunkin'"] },
};
export const isBrandKind = (k: unknown): k is BrandKind => k === "gas" || k === "food";

export const MAX_BRANDS = 12;
const letters = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]/gu) ?? [];

/** Names picked or typed, cleaned up: no blanks, no repeats ("bucees" and "Buc-ee's" are the same), at most 12. */
export function cleanBrands(list: unknown): string[] {
  const out = new Map<string, string>();
  for (const v of Array.isArray(list) ? list : []) {
    if (typeof v !== "string") continue;
    const name = v.trim().slice(0, 40), key = letters(name).join("");
    if (key.length >= 2 && !out.has(key)) out.set(key, name);
  }
  return [...out.values()].slice(0, MAX_BRANDS);
}
export const sameBrand = (a: string, b: string) => letters(a).join("") === letters(b).join("");

/**
 * A pattern for these names that works both here and in the map data service. Only letters and digits go in, and
 * punctuation or a space may sit between any two, so "racetrac" finds "Race Trac" and "bucees" finds "Buc-ee's".
 * Whole words only: "BP" doesn't find "Subpar Pizza".
 */
export function brandPattern(names: string[]): string {
  const one = (n: string) => letters(n).join("[^a-z0-9]{0,3}");
  return `(^|[^a-z0-9])(${names.map(one).join("|")})($|[^a-z0-9])`;
}
