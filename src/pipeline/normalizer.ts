const aliases: Record<string, string> = {
  "the-lobby": "level-0",
  threshold: "level-0",
  "habitable-zone": "level-1",
  "pipe-dreams": "level-2",
  "abandoned-utility-halls": "level-2",
  "electrical-station": "level-3",
  "empty-office": "level-4",
  "terror-hotel": "level-5",
  "lights-out": "level-6",
  thalassophobia: "level-7",
  "cave-systems": "level-8",
  "the-suburbs": "level-9",
  "bumper-crop": "level-10",
  "the-city-that-never-sleeps": "level-11",
};
const excluded = new Set([
  "the-m-e-g",
  "the-backrooms-wiki",
  "licensing-guide",
  "basics-of-the-backrooms-a-guide",
  "backrooms-wiki",
  "b-n-t-g",
  "phenomene-1-fr",
  "archived-pages",
  "authors-pages-cn",
  "backrooms-entertainment-hub",
  "the-frontrooms",
  "the-metro",
  "blue-channel",
  "newsroom",
  "test",
  "enigmatic-series-cn",
  "level",
  "level-c",
  "componentsd-class",
]);
const rawRejectPrefixes = [
  "fragment:",
  "component:",
  "theme:",
  "css:",
  "system:",
  "forum:",
  "nav:",
  "search:",
  "local--",
  "archived:",
];
const nonLevelPrefixes = [
  "entity-",
  "object-",
  "phenomenon-",
  "phenomene-",
  "group-",
  "author",
  "tale-",
  "contest",
  "sandbox",
  "guide-",
  "how-to-",
  "b-rooms-vol-",
  "bntg-",
  "c1-",
  "fragment",
  "component",
  "theme-",
];

export function normalizeLevelId(rawId: string): string | undefined {
  if (!rawId || rawId.includes("%20") || rawId.includes("%2520")) return undefined;
  let clean = decodeURIComponent(rawId)
    .replaceAll(".", "-")
    .split("/")
    .at(-1)!
    .split(/[?#]/)[0]
    .trim()
    .toLowerCase();
  let changed = true;
  while (changed) {
    changed = false;
    for (const prefix of ["trimmed:", "old:", "archived:"])
      if (clean.startsWith(prefix)) {
        clean = clean.slice(prefix.length);
        changed = true;
        break;
      }
  }
  if (rawRejectPrefixes.some((prefix) => clean.startsWith(prefix))) return undefined;
  clean = clean
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/^-|-$/g, "");
  if (
    !clean ||
    /[a-z]20[a-z]/.test(clean) ||
    excluded.has(clean) ||
    nonLevelPrefixes.some((p) => clean.startsWith(p))
  )
    return undefined;
  if (aliases[clean]) return aliases[clean];
  if (clean.startsWith("level-") || clean.startsWith("sub-layer-")) return clean;
  if (/^\d+$/.test(clean)) return `level-${clean}`;
  const level = clean.match(/^level-?([a-z0-9.-]+)$/);
  if (level) return `level-${level[1].replace(/^-|-$/g, "")}`;
  if (clean.startsWith("unnumbered")) {
    const rest = clean.replace(/^unnumbered-?level-?/, "").replace(/^-|-$/g, "");
    return rest ? `unnumbered-${rest}` : undefined;
  }
  return clean;
}
