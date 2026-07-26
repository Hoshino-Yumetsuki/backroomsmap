const LEVEL_ALIASES: Record<string, string> = {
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

const EXCLUDED_SLUGS = new Set([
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

const RAW_REJECT_PREFIXES = [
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

const NON_LEVEL_PREFIXES = [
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

export function normalizeLevelId(rawId: string): string | null {
  if (!rawId || rawId.includes("%20") || rawId.includes("%2520")) return null;

  let decoded: string;
  try {
    decoded = decodeURIComponent(rawId);
  } catch {
    decoded = rawId;
  }

  const pathPart = decoded.replaceAll(".", "-").split("/").at(-1) ?? "";
  let clean = pathPart.split("?")[0]!.split("#")[0]!.trim().toLowerCase();

  while (true) {
    const prefix = ["trimmed:", "old:", "archived:"].find((value) => clean.startsWith(value));
    if (!prefix) break;
    clean = clean.slice(prefix.length);
  }

  if (RAW_REJECT_PREFIXES.some((prefix) => clean.startsWith(prefix))) return null;

  clean = clean
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/^-|-$/g, "");

  if (!clean || /[a-z]20[a-z]/.test(clean) || EXCLUDED_SLUGS.has(clean)) return null;
  if (NON_LEVEL_PREFIXES.some((prefix) => clean.startsWith(prefix))) return null;
  if (LEVEL_ALIASES[clean]) return LEVEL_ALIASES[clean]!;
  if (clean.startsWith("level-") || clean.startsWith("sub-layer-")) return clean;
  if (/^\d+$/.test(clean)) return `level-${clean}`;

  const levelText = /^level\s*-?\s*([a-z0-9.-]+)$/.exec(clean);
  if (levelText) return `level-${levelText[1]!.replace(/^-|-$/g, "")}`;

  if (clean.startsWith("unnumbered")) {
    const name = clean.replace(/^unnumbered-?level-?/, "").replace(/^-|-$/g, "");
    return name ? `unnumbered-${name}` : null;
  }

  return clean;
}

export const normalize_level_id = normalizeLevelId;
